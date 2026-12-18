import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  AuthorizationError,
  assertNotLastSuperAdmin,
  canManageTargetUser,
  requireSystemPermission,
} from "@/lib/permissions/evaluator";
import { hashPassword, validatePasswordStrength } from "@/lib/security/crypto";
import { SYSTEM_ROLE_SLUGS } from "@/config/constants";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "users.view");
    }
    const { id } = await context.params;
    const permCheck = await canManageTargetUser(ctx, id);
    if (!permCheck.allowed && ctx.userId !== id && !ctx.isSuperAdmin) {
      return jsonError(permCheck.reason || "Access denied.", 403);
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        designation: true,
        isActive: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          select: { role: { select: { id: true, name: true, slug: true } } },
        },
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            action: true,
            resourceType: true,
            description: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    if (!user) return jsonError("User not found.", 404);

    return jsonOk({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        designation: user.designation,
        isActive: user.isActive,
        twoFactorEnabled: user.twoFactorEnabled,
        lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
        createdAt: user.createdAt.toISOString(),
        roles: user.userRoles.map((ur) => ur.role),
        activity: user.auditLogs.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  employeeId: z.string().trim().max(40).nullable().optional(),
  phoneNumber: z.string().trim().max(40).nullable().optional(),
  designation: z.string().trim().max(100).nullable().optional(),
  isActive: z.boolean().optional(),
  restore: z.boolean().optional(),
  roleId: z.string().uuid().optional(),
  departmentIds: z.array(z.string().uuid()).optional(),
  newPassword: z.string().optional(),
  revokeSessions: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user: actor, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;
    const body = await request.json();
    const input = patchUserSchema.parse(body);

    const check = await canManageTargetUser(ctx, id);
    if (!check.allowed) {
      return jsonError(check.reason || "Permission denied.", 403);
    }

    if (input.isActive === false) {
      await assertNotLastSuperAdmin(id);
    }

    if (input.roleId) {
      const targetRole = await prisma.role.findUnique({
        where: { id: input.roleId },
      });
      if (!targetRole) return jsonError("Role not found.", 404);
      if (!ctx.isSuperAdmin) {
        if (
          targetRole.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN ||
          targetRole.priority >= ctx.maxRolePriority
        ) {
          throw new AuthorizationError(
            "Cannot assign a role equal to or higher than your own.",
          );
        }
      }
      if (targetRole.slug !== SYSTEM_ROLE_SLUGS.SUPER_ADMIN) {
        await assertNotLastSuperAdmin(id);
      }
    }

    if (input.departmentIds && !ctx.isSuperAdmin) {
      const unauthorized = input.departmentIds.some(
        (did) => !ctx.managedDepartmentIds.includes(did),
      );
      if (unauthorized) {
        throw new AuthorizationError(
          "Cannot assign departments outside your authority.",
        );
      }
    }

    let passwordHash: string | undefined;
    if (input.newPassword) {
      const strength = validatePasswordStrength(input.newPassword);
      if (!strength.valid) {
        return jsonError(strength.error || "Weak password.", 400);
      }
      passwordHash = await hashPassword(input.newPassword);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (input.roleId) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.create({ data: { userId: id, roleId: input.roleId } });
      }
      if (input.departmentIds) {
        await tx.departmentMember.deleteMany({ where: { userId: id } });
        for (const deptId of input.departmentIds) {
          await tx.departmentMember.create({
            data: { userId: id, departmentId: deptId },
          });
        }
      }

      return tx.user.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.employeeId !== undefined
            ? { employeeId: input.employeeId }
            : {}),
          ...(input.phoneNumber !== undefined
            ? { phoneNumber: input.phoneNumber }
            : {}),
          ...(input.designation !== undefined
            ? { designation: input.designation }
            : {}),
          ...(input.restore ? { deletedAt: null, isActive: true } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(passwordHash ? { passwordHash, passwordChangedAt: new Date() } : {}),
          ...(input.revokeSessions || input.isActive === false || passwordHash
            ? { sessionVersion: { increment: 1 } }
            : {}),
        },
        select: { id: true, email: true, name: true, isActive: true, deletedAt: true },
      });
    });

    await recordAuditLog({
      actorId: actor.id,
      action: input.restore
        ? "USER_RESTORED"
        : input.isActive === false
          ? "USER_DEACTIVATED"
          : input.roleId
            ? "USER_ROLE_CHANGED"
            : "USER_UPDATED",
      resourceType: "USER",
      resourceId: id,
      description: `Updated user ${updated.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user: actor, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;

    if (actor.id === id) {
      return jsonError("You cannot delete your own account.", 400);
    }

    const check = await canManageTargetUser(ctx, id);
    if (!check.allowed) {
      return jsonError(check.reason || "Permission denied.", 403);
    }

    await assertNotLastSuperAdmin(id);

    const removed = await prisma.user.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
      select: { email: true },
    });

    await recordAuditLog({
      actorId: actor.id,
      action: "USER_DELETED",
      resourceType: "USER",
      resourceId: id,
      description: `Removed user account ${removed.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "User account removed." });
  } catch (error) {
    return handleApiError(error);
  }
}
