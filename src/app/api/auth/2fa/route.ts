import { NextRequest } from "next/server";
import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  decryptString,
  encryptString,
  verifyPassword,
} from "@/lib/security/crypto";

const enableSchema = z.object({
  secret: z.string().min(16),
  code: z.string().regex(/^\d{6}$/, "Enter a 6-digit verification code."),
});

const disableSchema = z.object({
  password: z.string().min(1),
});

export async function GET() {
  try {
    const { user } = await requireApiAuth();
    const secret = generateSecret();
    const appName = process.env.APP_NAME || "Asset Management";
    const otpauthUrl = generateURI({
      issuer: appName,
      label: user.email,
      secret,
    });
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

    return jsonOk({
      secret,
      otpauthUrl,
      qrDataUrl,
      enabled: user.twoFactorEnabled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { secret, code } = enableSchema.parse(body);

    const check = verifySync({ secret, token: code, epochTolerance: 30 });
    if (!check.valid) {
      return jsonError("Invalid authenticator code. Please try again.", 400);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorSecretEncrypted: encryptString(secret),
      },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_2FA_ENABLED",
      resourceType: "USER",
      resourceId: user.id,
      description: `Two-factor authentication enabled for ${user.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "Two-factor authentication is now enabled." });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { password } = disableSchema.parse(body);

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { passwordHash: true, twoFactorSecretEncrypted: true },
    });

    if (!dbUser?.passwordHash) {
      return jsonError("Cannot verify account password.", 400);
    }

    const validPassword = await verifyPassword(password, dbUser.passwordHash);
    if (!validPassword) {
      return jsonError("Incorrect password.", 400);
    }

    // Verify secret decrypts cleanly if present (audit completeness)
    if (dbUser.twoFactorSecretEncrypted) {
      decryptString(dbUser.twoFactorSecretEncrypted);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecretEncrypted: null,
      },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_2FA_DISABLED",
      resourceType: "USER",
      resourceId: user.id,
      description: `Two-factor authentication disabled for ${user.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "Two-factor authentication has been disabled." });
  } catch (error) {
    return handleApiError(error);
  }
}
