import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/http/api-response";

const patchSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAllRead: z.boolean().optional(),
});

const prefSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  onFolderAssigned: z.boolean().optional(),
  onFileShared: z.boolean().optional(),
  onAccessRequest: z.boolean().optional(),
  onPermissionChanged: z.boolean().optional(),
  onStorageThreshold: z.boolean().optional(),
  onUploadCompleted: z.boolean().optional(),
  onSecurityAlert: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const unreadOnly = request.nextUrl.searchParams.get("unread") === "1";

    const [notifications, unreadCount, preferences] = await Promise.all([
      prisma.notification.findMany({
        where: {
          userId: user.id,
          ...(unreadOnly ? { isRead: false } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.notification.count({
        where: { userId: user.id, isRead: false },
      }),
      prisma.notificationPreference.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id },
      }),
    ]);

    return jsonOk({
      notifications: notifications.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
        readAt: n.readAt ? n.readAt.toISOString() : null,
      })),
      unreadCount,
      preferences,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const body = await request.json();

    if ("preferences" in body) {
      const prefs = prefSchema.parse(body.preferences);
      const updated = await prisma.notificationPreference.upsert({
        where: { userId: user.id },
        update: prefs,
        create: { userId: user.id, ...prefs },
      });
      return jsonOk({ preferences: updated });
    }

    const { notificationId, markAllRead } = patchSchema.parse(body);

    if (markAllRead) {
      await prisma.notification.updateMany({
        where: { userId: user.id, isRead: false },
        data: { isRead: true, readAt: new Date() },
      });
      return jsonOk({ ok: true });
    }

    if (notificationId) {
      await prisma.notification.updateMany({
        where: { id: notificationId, userId: user.id },
        data: { isRead: true, readAt: new Date() },
      });
      return jsonOk({ ok: true });
    }

    return jsonOk({ ok: false });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { user } = await requireApiAuth();
    const id = request.nextUrl.searchParams.get("id");
    if (id) {
      await prisma.notification.deleteMany({
        where: { id, userId: user.id },
      });
    } else {
      await prisma.notification.deleteMany({
        where: { userId: user.id, isRead: true },
      });
    }
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
