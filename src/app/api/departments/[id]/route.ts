import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  AuthorizationError,
  requireSystemPermission,
} from "@/lib/permissions/evaluator";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { ctx } = await requireApiAuth();
    const { id } = await context.params;

    if (
      !ctx.isSuperAdmin &&
      !ctx.departmentIds.includes(id) &&
      !ctx.managedDepartmentIds.includes(id)
    ) {
      throw new AuthorizationError("You do not have access to this department.");
    }

    const department = await prisma.department.findUnique({
      where: { id },
      include: {
        adminUser: { select: { id: true, name: true, email: true } },
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                designation: true,
                isActive: true,
              },
            },
          },
        },
        folders: {
          where: { isDeleted: false },
          select: {
            id: true,
            name: true,
            color: true,
            updatedAt: true,
            _count: { select: { files: { where: { isDeleted: false } } } },
          },
        },
        files: {
          where: { isDeleted: false },
          orderBy: { updatedAt: "desc" },
          take: 25,
          select: {
            id: true,
            name: true,
            extension: true,
            sizeBytes: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!department) return jsonError("Department not found.", 404);

    const usedBytes = department.files.reduce(
      (s, f) => s + Number(f.sizeBytes),
      0,
    );

    const activity = await prisma.auditLog.findMany({
      where: {
        OR: [
          { resourceType: "DEPARTMENT", resourceId: id },
          {
            actorId: {
              in: department.members.map((m) => m.userId),
            },
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { actor: { select: { name: true } } },
    });

    return jsonOk({
      department: {
        id: department.id,
        name: department.name,
        description: department.description,
        isActive: department.isActive,
        adminUser: department.adminUser,
        quotaBytes: department.quotaBytes ? Number(department.quotaBytes) : null,
        usedBytes,
        members: department.members.map((m) => ({
          ...m.user,
          isDeptAdmin: m.isDeptAdmin,
        })),
        folders: department.folders.map((f) => ({
          id: f.id,
          name: f.name,
          color: f.color,
          fileCount: f._count.files,
          updatedAt: f.updatedAt.toISOString(),
        })),
        files: department.files.map((f) => ({
          ...f,
          sizeBytes: Number(f.sizeBytes),
          updatedAt: f.updatedAt.toISOString(),
        })),
        activity: activity.map((a) => ({
          id: a.id,
          action: a.action,
          description: a.description,
          actorName: a.actor?.name ?? "System",
          createdAt: a.createdAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchDeptSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(400).nullable().optional(),
  isActive: z.boolean().optional(),
  adminUserId: z.string().uuid().nullable().optional(),
  quotaGb: z.number().positive().nullable().optional(),
  memberIds: z.array(z.string().uuid()).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const { id } = await context.params;
    if (!ctx.isSuperAdmin && !ctx.managedDepartmentIds.includes(id)) {
      requireSystemPermission(ctx, "departments.manage");
    }

    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const input = patchDeptSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      if (input.memberIds) {
        await tx.departmentMember.deleteMany({ where: { departmentId: id } });
        for (const uid of input.memberIds) {
          await tx.departmentMember.create({
            data: {
              departmentId: id,
              userId: uid,
              isDeptAdmin: uid === input.adminUserId,
            },
          });
        }
      }

      return tx.department.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.adminUserId !== undefined
            ? { adminUserId: input.adminUserId }
            : {}),
          ...(input.quotaGb !== undefined
            ? {
                quotaBytes: input.quotaGb
                  ? BigInt(Math.round(input.quotaGb * 1024 * 1024 * 1024))
                  : null,
              }
            : {}),
        },
      });
    });

    await recordAuditLog({
      actorId: user.id,
      action: "DEPARTMENT_UPDATED",
      resourceType: "DEPARTMENT",
      resourceId: id,
      description: `Updated department "${updated.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({
      department: {
        ...updated,
        quotaBytes: updated.quotaBytes ? Number(updated.quotaBytes) : null,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
