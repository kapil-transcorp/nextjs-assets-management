import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { requireSystemPermission } from "@/lib/permissions/evaluator";
import { SYSTEM_ROLE_SLUGS } from "@/config/constants";

export async function GET() {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin) {
      requireSystemPermission(ctx, "roles.manage");
    }

    const [roles, permissions] = await Promise.all([
      prisma.role.findMany({
        orderBy: { priority: "desc" },
        include: {
          rolePermissions: {
            include: { permission: true },
          },
          _count: { select: { userRoles: true } },
        },
      }),
      prisma.permission.findMany({
        orderBy: [{ category: "asc" }, { name: "asc" }],
      }),
    ]);

    return jsonOk({
      roles: roles.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        description: r.description,
        isSystem: r.isSystem,
        priority: r.priority,
        userCount: r._count.userRoles,
        permissionKeys: r.rolePermissions.map((rp) => rp.permission.key),
      })),
      permissions,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().max(300).optional(),
  priority: z.number().int().min(1).max(49).default(20),
  permissionKeys: z.array(z.string()).default([]),
});

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    requireSystemPermission(ctx, "roles.manage");
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const input = createRoleSchema.parse(body);

    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const existing = await prisma.role.findFirst({
      where: { OR: [{ slug }, { name: input.name }] },
    });
    if (existing) {
      return jsonError("Role name already exists.", 409);
    }

    const perms = await prisma.permission.findMany({
      where: { key: { in: input.permissionKeys } },
    });

    const role = await prisma.role.create({
      data: {
        name: input.name,
        slug,
        description: input.description || null,
        priority: input.priority,
        isSystem: false,
        rolePermissions: {
          create: perms.map((p) => ({ permissionId: p.id })),
        },
      },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "ROLE_CREATED",
      resourceType: "ROLE",
      resourceId: role.id,
      description: `Created role "${role.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ role }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

const patchRoleSchema = z.object({
  roleId: z.string().uuid(),
  permissionKeys: z.array(z.string()),
  description: z.string().max(300).optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    requireSystemPermission(ctx, "roles.manage");
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const input = patchRoleSchema.parse(body);

    const role = await prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) return jsonError("Role not found.", 404);
    if (role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN) {
      return jsonError(
        "Super Admin always holds full system permissions and cannot be restricted.",
        400,
      );
    }

    const perms = await prisma.permission.findMany({
      where: { key: { in: input.permissionKeys } },
    });

    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
      ...perms.map((p) =>
        prisma.rolePermission.create({
          data: { roleId: role.id, permissionId: p.id },
        }),
      ),
      ...(input.description !== undefined
        ? [
            prisma.role.update({
              where: { id: role.id },
              data: { description: input.description },
            }),
          ]
        : []),
    ]);

    await recordAuditLog({
      actorId: user.id,
      action: "ROLE_PERMISSIONS_UPDATED",
      resourceType: "ROLE",
      resourceId: role.id,
      description: `Updated permissions for role "${role.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterValue: { permissionKeys: input.permissionKeys },
    });

    return jsonOk({ message: "Role permissions updated." });
  } catch (error) {
    return handleApiError(error);
  }
}
