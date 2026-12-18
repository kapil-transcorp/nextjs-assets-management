import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import { requireSystemPermission } from "@/lib/permissions/evaluator";

export async function GET() {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "storage.view");
    }

    const deptFilter = ctx.isSuperAdmin
      ? {}
      : { departmentId: { in: ctx.managedDepartmentIds } };

    const [
      orgQuota,
      activeFiles,
      deletedFiles,
      allVersions,
      departments,
      providers,
    ] = await Promise.all([
      prisma.storageQuota.findFirst({
        where: { targetType: "ORGANIZATION", targetId: null },
      }),
      prisma.file.findMany({
        where: { isDeleted: false, ...deptFilter },
        orderBy: { sizeBytes: "desc" },
        select: {
          id: true,
          name: true,
          extension: true,
          sizeBytes: true,
          ownerId: true,
          owner: { select: { id: true, name: true, email: true } },
          departmentId: true,
          department: { select: { name: true } },
          folder: { select: { name: true } },
        },
      }),
      prisma.file.aggregate({
        where: { isDeleted: true, ...deptFilter },
        _sum: { sizeBytes: true },
        _count: true,
      }),
      prisma.fileVersion.aggregate({
        where: { file: deptFilter },
        _sum: { sizeBytes: true },
        _count: true,
      }),
      prisma.department.findMany({
        where: ctx.isSuperAdmin
          ? { isActive: true }
          : { id: { in: ctx.managedDepartmentIds } },
        include: {
          files: {
            where: { isDeleted: false },
            select: { sizeBytes: true },
          },
        },
      }),
      prisma.storageProvider.findMany({
        orderBy: { isDefault: "desc" },
        select: { id: true, name: true, type: true, isDefault: true, isActive: true },
      }),
    ]);

    const activeBytes = activeFiles.reduce((s, f) => s + Number(f.sizeBytes), 0);
    const totalVersionsBytes = Number(allVersions._sum.sizeBytes ?? 0);
    const trashBytes = Number(deletedFiles._sum.sizeBytes ?? 0);
    const versionHistoryBytes = Math.max(0, totalVersionsBytes - activeBytes);
    const usedBytes = Math.max(activeBytes + trashBytes, totalVersionsBytes);
    const quotaBytes = Number(
      orgQuota?.limitBytes ?? BigInt(100) * BigInt(1024) * BigInt(1024) * BigInt(1024),
    );

    const userMap = new Map<
      string,
      { id: string; name: string; email: string; sizeBytes: number; fileCount: number }
    >();
    const typeMap = new Map<string, { extension: string; sizeBytes: number; count: number }>();

    for (const f of activeFiles) {
      const u = userMap.get(f.ownerId) ?? {
        id: f.owner.id,
        name: f.owner.name,
        email: f.owner.email,
        sizeBytes: 0,
        fileCount: 0,
      };
      u.sizeBytes += Number(f.sizeBytes);
      u.fileCount += 1;
      userMap.set(f.ownerId, u);

      const ext = f.extension.toUpperCase() || "OTHER";
      const t = typeMap.get(ext) ?? { extension: ext, sizeBytes: 0, count: 0 };
      t.sizeBytes += Number(f.sizeBytes);
      t.count += 1;
      typeMap.set(ext, t);
    }

    return jsonOk({
      summary: {
        quotaBytes,
        usedBytes,
        availableBytes: Math.max(0, quotaBytes - usedBytes),
        usagePct:
          quotaBytes > 0
            ? Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10)
            : 0,
        activeBytes,
        versionHistoryBytes,
        trashBytes,
        trashCount: deletedFiles._count,
        versionCount: allVersions._count,
      },
      departmentUsage: departments
        .map((d) => ({
          id: d.id,
          name: d.name,
          usedBytes: d.files.reduce((s, f) => s + Number(f.sizeBytes), 0),
          quotaBytes: d.quotaBytes ? Number(d.quotaBytes) : null,
        }))
        .sort((a, b) => b.usedBytes - a.usedBytes),
      userUsage: [...userMap.values()]
        .sort((a, b) => b.sizeBytes - a.sizeBytes)
        .slice(0, 15),
      fileTypeDistribution: [...typeMap.values()].sort(
        (a, b) => b.sizeBytes - a.sizeBytes,
      ),
      largestFiles: activeFiles.slice(0, 12).map((f) => ({
        id: f.id,
        name: f.name,
        extension: f.extension,
        sizeBytes: Number(f.sizeBytes),
        ownerName: f.owner.name,
        departmentName: f.department?.name ?? "Organization",
        folderName: f.folder?.name ?? "Root",
      })),
      providers,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const quotaPatchSchema = z.object({
  orgQuotaGb: z.number().positive(),
  warningThresholdPct: z.number().int().min(50).max(99).default(85),
});

export async function PATCH(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    requireSystemPermission(ctx, "storage.manage");
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { orgQuotaGb, warningThresholdPct } = quotaPatchSchema.parse(body);

    const limitBytes = BigInt(Math.round(orgQuotaGb * 1024 * 1024 * 1024));
    const existing = await prisma.storageQuota.findFirst({
      where: { targetType: "ORGANIZATION", targetId: null },
    });

    if (existing) {
      await prisma.storageQuota.update({
        where: { id: existing.id },
        data: { limitBytes, warningThresholdPct },
      });
    } else {
      await prisma.storageQuota.create({
        data: {
          targetType: "ORGANIZATION",
          targetId: null,
          limitBytes,
          warningThresholdPct,
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      action: "STORAGE_QUOTA_UPDATED",
      resourceType: "STORAGE",
      description: `Updated organization storage quota to ${orgQuotaGb} GB`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "Organization quota updated." });
  } catch (error) {
    return handleApiError(error);
  }
}
