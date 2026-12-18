import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonOk } from "@/lib/http/api-response";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);

    await prisma.user.update({
      where: { id: user.id },
      data: { sessionVersion: { increment: 1 } },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "AUTH_LOGOUT_ALL_DEVICES",
      resourceType: "USER",
      resourceId: user.id,
      description: `User revoked all active sessions (${user.email})`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({
      message: "All active sessions have been revoked. Please sign in again.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
