import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  hashPassword,
  sha256Hex,
  validatePasswordStrength,
} from "@/lib/security/crypto";
import { resetPasswordSchema } from "@/lib/validation/auth";

export async function POST(request: NextRequest) {
  try {
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { token, password } = resetPasswordSchema.parse(body);

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return jsonError(strength.error || "Password does not meet security requirements.", 400);
    }

    const tokenHash = sha256Hex(token);
    const record = await prisma.verificationToken.findUnique({
      where: { tokenHash },
    });

    if (
      !record ||
      record.purpose !== "PASSWORD_RESET" ||
      record.usedAt !== null ||
      record.expires <= new Date()
    ) {
      return jsonError("This password reset link is invalid or has expired.", 400);
    }

    const user = await prisma.user.findUnique({
      where: { email: record.identifier },
      select: { id: true, email: true, isActive: true, deletedAt: true },
    });

    if (!user || !user.isActive || user.deletedAt) {
      return jsonError("Account is inactive or unavailable.", 400);
    }

    const passwordHash = await hashPassword(password);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          failedLoginAttempts: 0,
          lockedUntil: null,
          sessionVersion: { increment: 1 },
        },
      }),
      prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_PASSWORD_RESET_COMPLETED",
      resourceType: "USER",
      resourceId: user.id,
      description: `Password reset completed for ${user.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "Your password has been updated. You can now sign in." });
  } catch (error) {
    return handleApiError(error);
  }
}
