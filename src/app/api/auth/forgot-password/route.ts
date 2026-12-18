import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { sendMail } from "@/lib/email/mailer";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { generateSecureToken, sha256Hex } from "@/lib/security/crypto";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { forgotPasswordSchema } from "@/lib/validation/auth";

export async function POST(request: NextRequest) {
  try {
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { email } = forgotPasswordSchema.parse(body);
    const normalizedEmail = email.toLowerCase();

    const rl = checkRateLimit(
      `forgot-password:${meta.ipAddress ?? "unknown"}:${normalizedEmail}`,
      { maxAttempts: 5, windowMs: 15 * 60 * 1000 },
    );
    if (!rl.allowed) {
      return jsonError(
        `Too many password reset requests. Try again in ${rl.retryAfterSeconds} seconds.`,
        429,
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true, email: true, isActive: true, deletedAt: true },
    });

    if (user && user.isActive && !user.deletedAt) {
      const rawToken = generateSecureToken(32);
      const tokenHash = sha256Hex(rawToken);
      const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await prisma.verificationToken.create({
        data: {
          identifier: user.email,
          tokenHash,
          purpose: "PASSWORD_RESET",
          expires,
        },
      });

      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
      const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

      await sendMail({
        to: user.email,
        subject: "Reset your Asset Management password",
        html: `<p>Hello ${user.name},</p><p>A password reset was requested for your account. Click the link below to set a new password (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you did not request this, you can safely ignore this message.</p>`,
        text: `Reset your password (valid for 1 hour): ${resetUrl}`,
      });

      await recordAuditLog({
        actorId: user.id,
        action: "AUTH_PASSWORD_RESET_REQUESTED",
        resourceType: "USER",
        resourceId: user.id,
        description: `Password reset requested for ${user.email}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return jsonOk({
      message:
        "If an active account exists for that email address, a password reset link has been sent.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
