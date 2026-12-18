import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { sendMail } from "@/lib/email/mailer";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  AuthorizationError,
  requireSystemPermission,
} from "@/lib/permissions/evaluator";
import {
  generateSecureToken,
  hashPassword,
  sha256Hex,
  validatePasswordStrength,
} from "@/lib/security/crypto";
import { SYSTEM_ROLE_SLUGS } from "@/config/constants";

export async function GET(request: NextRequest) {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "users.view");
    }

    const sp = request.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const roleId = sp.get("roleId") || "";
    const status = sp.get("status") || "all";
    const page = Math.max(1, Number(sp.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") || 15)));

    const adminScopeWhere = ctx.isSuperAdmin
      ? {}
      : {
          userRoles: {
            none: { role: { slug: SYSTEM_ROLE_SLUGS.SUPER_ADMIN } },
          },
        };

    const where = {
      ...(status === "deleted"
        ? { deletedAt: { not: null } }
        : status === "all"
          ? {}
          : { deletedAt: null }),
      ...adminScopeWhere,
      ...(status === "active"
        ? { isActive: true }
        : status === "inactive"
          ? { isActive: false }
          : {}),
      ...(roleId ? { userRoles: { some: { roleId } } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { designation: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, users, invitations] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          employeeId: true,
          phoneNumber: true,
          avatarUrl: true,
          designation: true,
          isActive: true,
          deletedAt: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          createdAt: true,
          userRoles: {
            select: { role: { select: { id: true, name: true, slug: true } } },
          },
          departmentMemberships: {
            select: {
              isDeptAdmin: true,
              department: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.userInvitation.findMany({
        where: {
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
        include: {
          role: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
          invitedBy: { select: { name: true } },
        },
      }),
    ]);

    return jsonOk({
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        employeeId: u.employeeId,
        phoneNumber: u.phoneNumber,
        avatarUrl: u.avatarUrl,
        designation: u.designation,
        isActive: u.isActive,
        deletedAt: u.deletedAt ? u.deletedAt.toISOString() : null,
        twoFactorEnabled: u.twoFactorEnabled,
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
        roles: u.userRoles.map((ur) => ur.role),
        departments: u.departmentMemberships.map((dm) => ({
          id: dm.department.id,
          name: dm.department.name,
          isDeptAdmin: dm.isDeptAdmin,
        })),
      })),
      invitations: invitations.map((inv) => ({
        id: inv.id,
        email: inv.email,
        name: inv.name,
        roleName: inv.role.name,
        departmentName: inv.department?.name ?? null,
        invitedByName: inv.invitedBy.name,
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const createUserSchema = z.object({
  mode: z.enum(["invite", "direct"]).default("invite"),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  employeeId: z.string().trim().max(40).optional().nullable(),
  phoneNumber: z.string().trim().max(40).optional().nullable(),
  designation: z.string().trim().max(100).optional().nullable(),
  roleId: z.string().uuid(),
  departmentId: z.string().uuid().optional().nullable(),
  password: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { user: actor, ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "users.manage");
    }
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const input = createUserSchema.parse(body);

    const role = await prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) return jsonError("Selected role not found.", 404);

    if (!ctx.isSuperAdmin) {
      if (
        role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN ||
        role.priority >= ctx.maxRolePriority
      ) {
        throw new AuthorizationError(
          "Admins cannot assign Super Admin or equal/higher priority roles.",
        );
      }
    }

    const email = input.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && !existing.deletedAt) {
      return jsonError("A user with this email address already exists.", 409);
    }

    if (input.mode === "direct") {
      if (!input.password) {
        return jsonError("Password is required for direct user creation.", 400);
      }
      const strength = validatePasswordStrength(input.password);
      if (!strength.valid) {
        return jsonError(strength.error || "Weak password.", 400);
      }
      const passwordHash = await hashPassword(input.password);

      const created = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            email,
            name: input.name,
            passwordHash,
            employeeId: input.employeeId || null,
            phoneNumber: input.phoneNumber || null,
            designation: input.designation || null,
            isActive: true,
            emailVerified: new Date(),
          },
        });
        await tx.userRole.create({
          data: { userId: u.id, roleId: role.id },
        });
        if (input.departmentId) {
          await tx.departmentMember.create({
            data: { userId: u.id, departmentId: input.departmentId },
          });
        }
        await tx.notificationPreference.create({ data: { userId: u.id } });
        return u;
      });

      await recordAuditLog({
        actorId: actor.id,
        action: "USER_CREATED",
        resourceType: "USER",
        resourceId: created.id,
        description: `Created user ${created.email} with role ${role.name}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return jsonOk({ user: { id: created.id, email: created.email } }, 201);
    }

    // Invitation mode
    const rawToken = generateSecureToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invitation = await prisma.userInvitation.create({
      data: {
        email,
        name: input.name,
        roleId: role.id,
        departmentId: input.departmentId ?? null,
        tokenHash,
        invitedById: actor.id,
        expiresAt,
      },
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const inviteUrl = `${appUrl}/accept-invitation?token=${encodeURIComponent(rawToken)}`;

    await sendMail({
      to: email,
      subject: "You have been invited to Asset Management",
      html: `<p>Hello ${input.name},</p><p>${actor.name} invited you to join Asset Management as <strong>${role.name}</strong>.</p><p>Accept your invitation (valid for 7 days): <a href="${inviteUrl}">${inviteUrl}</a></p>`,
      text: `Accept your invitation: ${inviteUrl}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      action: "USER_INVITED",
      resourceType: "USER",
      resourceId: invitation.id,
      description: `Invited ${email} with role ${role.name}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk(
      {
        invitation: {
          id: invitation.id,
          email: invitation.email,
          inviteUrl,
        },
      },
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
