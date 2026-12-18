import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  hashPassword,
  sha256Hex,
  validatePasswordStrength,
} from "@/lib/security/crypto";
import { acceptInvitationSchema } from "@/lib/validation/auth";

export async function GET(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get("token");
    if (!token) {
      return jsonError("Invitation token is required.", 400);
    }

    const tokenHash = sha256Hex(token);
    const invitation = await prisma.userInvitation.findUnique({
      where: { tokenHash },
      select: {
        email: true,
        name: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        role: { select: { name: true } },
        department: { select: { name: true } },
      },
    });

    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date()
    ) {
      return jsonError("Invitation is invalid, revoked, or has expired.", 400);
    }

    return jsonOk({
      email: invitation.email,
      name: invitation.name,
      roleName: invitation.role.name,
      departmentName: invitation.department?.name ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { token, name, password } = acceptInvitationSchema.parse(body);

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return jsonError(strength.error || "Weak password.", 400);
    }

    const tokenHash = sha256Hex(token);
    const invitation = await prisma.userInvitation.findUnique({
      where: { tokenHash },
    });

    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date()
    ) {
      return jsonError("Invitation is invalid, revoked, or has expired.", 400);
    }

    const passwordHash = await hashPassword(password);
    const email = invitation.email.toLowerCase();

    const user = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email } });
      if (existing && existing.passwordHash && !existing.deletedAt) {
        throw new Error("An active user with this email already exists.");
      }

      const savedUser = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: {
              name,
              passwordHash,
              isActive: true,
              deletedAt: null,
              emailVerified: new Date(),
              passwordChangedAt: new Date(),
              sessionVersion: { increment: 1 },
            },
          })
        : await tx.user.create({
            data: {
              email,
              name,
              passwordHash,
              isActive: true,
              emailVerified: new Date(),
              passwordChangedAt: new Date(),
            },
          });

      await tx.userRole.upsert({
        where: {
          userId_roleId: { userId: savedUser.id, roleId: invitation.roleId },
        },
        update: {},
        create: { userId: savedUser.id, roleId: invitation.roleId },
      });

      if (invitation.departmentId) {
        await tx.departmentMember.upsert({
          where: {
            departmentId_userId: {
              departmentId: invitation.departmentId,
              userId: savedUser.id,
            },
          },
          update: {},
          create: {
            departmentId: invitation.departmentId,
            userId: savedUser.id,
          },
        });
      }

      await tx.notificationPreference.upsert({
        where: { userId: savedUser.id },
        update: {},
        create: { userId: savedUser.id },
      });

      await tx.userInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });

      return savedUser;
    });

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_INVITATION_ACCEPTED",
      resourceType: "USER",
      resourceId: user.id,
      description: `User accepted invitation and activated account (${user.email})`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({
      message: "Account activated successfully. You may now sign in.",
      email: user.email,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
