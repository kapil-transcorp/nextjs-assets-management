import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/security/crypto";
import { changePasswordSchema } from "@/lib/validation/auth";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { currentPassword, newPassword, logoutAllDevices } =
      changePasswordSchema.parse(body);

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    if (!dbUser?.passwordHash) {
      return jsonError("Password authentication is not configured for this account.", 400);
    }

    const validCurrent = await verifyPassword(currentPassword, dbUser.passwordHash);
    if (!validCurrent) {
      return jsonError("Current password is incorrect.", 400);
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return jsonError(strength.error || "Password is too weak.", 400);
    }

    const newHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        passwordChangedAt: new Date(),
        ...(logoutAllDevices ? { sessionVersion: { increment: 1 } } : {}),
      },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_PASSWORD_CHANGED",
      resourceType: "USER",
      resourceId: user.id,
      description: `User changed password${logoutAllDevices ? " and revoked all sessions" : ""}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({
      message: "Password updated successfully.",
      sessionsRevoked: Boolean(logoutAllDevices),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
