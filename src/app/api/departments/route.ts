import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { requireSystemPermission } from "@/lib/permissions/evaluator";

export async function GET() {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "departments.view");
    }

    const departments = await prisma.department.findMany({
      where: ctx.isSuperAdmin
        ? {}
        : {
            id: {
              in: [...new Set([...ctx.departmentIds, ...ctx.managedDepartmentIds])],
            },
          },
      orderBy: { name: "asc" },
      include: {
        adminUser: { select: { id: true, name: true, email: true } },
        _count: {
          select: {
            members: true,
            folders: { where: { isDeleted: false } },
            files: { where: { isDeleted: false } },
          },
        },
        files: {
          where: { isDeleted: false },
          select: { sizeBytes: true },
        },
      },
    });

    return jsonOk({
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        slug: d.slug,
        description: d.description,
        isActive: d.isActive,
        adminUser: d.adminUser,
        quotaBytes: d.quotaBytes ? Number(d.quotaBytes) : null,
        usedBytes: d.files.reduce((s, f) => s + Number(f.sizeBytes), 0),
        memberCount: d._count.members,
        folderCount: d._count.folders,
        fileCount: d._count.files,
        createdAt: d.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const createDeptSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(400).optional().nullable(),
  adminUserId: z.string().uuid().optional().nullable(),
  quotaGb: z.number().positive().optional().nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    requireSystemPermission(ctx, "departments.manage");
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const input = createDeptSchema.parse(body);

    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const existing = await prisma.department.findFirst({
      where: { OR: [{ slug }, { name: input.name }] },
    });
    if (existing) {
      return jsonError("A department with that name already exists.", 409);
    }

    const quotaBytes = input.quotaGb
      ? BigInt(Math.round(input.quotaGb * 1024 * 1024 * 1024))
      : null;

    const dept = await prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          name: input.name,
          slug,
          description: input.description || null,
          adminUserId: input.adminUserId || null,
          quotaBytes,
        },
      });
      if (input.adminUserId) {
        await tx.departmentMember.upsert({
          where: {
            departmentId_userId: {
              departmentId: created.id,
              userId: input.adminUserId,
            },
          },
          update: { isDeptAdmin: true },
          create: {
            departmentId: created.id,
            userId: input.adminUserId,
            isDeptAdmin: true,
          },
        });
      }
      return created;
    });

    await recordAuditLog({
      actorId: user.id,
      action: "DEPARTMENT_CREATED",
      resourceType: "DEPARTMENT",
      resourceId: dept.id,
      description: `Created department "${dept.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk(
      {
        department: {
          ...dept,
          quotaBytes: dept.quotaBytes ? Number(dept.quotaBytes) : null,
        },
      },
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
