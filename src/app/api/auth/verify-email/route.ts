import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { sha256Hex } from "@/lib/security/crypto";

const verifySchema = z.object({
  token: z.string().min(16),
});

export async function POST(request: NextRequest) {
  try {
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { token } = verifySchema.parse(body);

    const tokenHash = sha256Hex(token);
    const record = await prisma.verificationToken.findUnique({
      where: { tokenHash },
    });

    if (
      !record ||
      record.purpose !== "EMAIL_VERIFY" ||
      record.usedAt !== null ||
      record.expires <= new Date()
    ) {
      return jsonError("Verification link is invalid or has expired.", 400);
    }

    const user = await prisma.user.findUnique({
      where: { email: record.identifier },
      select: { id: true, email: true },
    });
    if (!user) {
      return jsonError("Account not found.", 404);
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: new Date() },
      }),
      prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_EMAIL_VERIFIED",
      resourceType: "USER",
      resourceId: user.id,
      description: `Email verified for ${user.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "Email address verified successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
