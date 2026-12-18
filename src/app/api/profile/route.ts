import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonOk } from "@/lib/http/api-response";

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phoneNumber: z.string().trim().max(40).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
});

export async function GET() {
  try {
    const { user } = await requireApiAuth();
    const record = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        employeeId: true,
        phoneNumber: true,
        designation: true,
        avatarUrl: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          include: { role: { select: { name: true, slug: true } } },
        },
        departmentMemberships: {
          include: { department: { select: { id: true, name: true } } },
        },
      },
    });
    return jsonOk({
      profile: {
        ...record,
        lastLoginAt: record.lastLoginAt?.toISOString() ?? null,
        createdAt: record.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const data = profileSchema.parse(body);

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: data.name,
        phoneNumber: data.phoneNumber || null,
        designation: data.designation || null,
      },
      select: { id: true, name: true, phoneNumber: true, designation: true },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "PROFILE_UPDATED",
      resourceType: "USER",
      resourceId: user.id,
      description: `User updated profile details (${user.email})`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ profile: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
