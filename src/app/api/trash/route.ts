import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import {
  AuthorizationError,
  authorizeFile,
  authorizeFolder,
  hasSystemPermission,
} from "@/lib/permissions/evaluator";
import { getStorageProvider } from "@/lib/storage";

async function purgeExpiredTrashItems() {
  const now = new Date();
  const expiredFiles = await prisma.file.findMany({
    where: { isDeleted: true, scheduledPurgeAt: { lte: now } },
    include: { versions: { select: { storageKey: true } } },
    take: 50,
  });

  if (expiredFiles.length > 0) {
    const { adapter } = await getStorageProvider();
    for (const f of expiredFiles) {
      for (const v of f.versions) {
        await adapter.deleteObject(v.storageKey).catch(() => {});
      }
      await prisma.file.delete({ where: { id: f.id } });
    }
  }

  await prisma.folder.deleteMany({
    where: {
      isDeleted: true,
      scheduledPurgeAt: { lte: now },
      children: { none: {} },
      files: { none: {} },
    },
  });
}

export async function GET() {
  try {
    const { user, ctx } = await requireApiAuth();
    await purgeExpiredTrashItems();

    const scopeWhere =
      ctx.isSuperAdmin || ctx.isAdmin
        ? {}
        : {
            OR: [{ ownerId: user.id }, { deletedById: user.id }],
          };

    const [deletedFolders, deletedFiles, activeFolders] = await Promise.all([
      prisma.folder.findMany({
        where: { isDeleted: true, ...scopeWhere },
        orderBy: { deletedAt: "desc" },
        include: {
          deletedBy: { select: { name: true } },
          parent: { select: { id: true, name: true } },
        },
      }),
      prisma.file.findMany({
        where: { isDeleted: true, ...scopeWhere },
        orderBy: { deletedAt: "desc" },
        include: {
          deletedBy: { select: { name: true } },
          folder: { select: { id: true, name: true } },
        },
      }),
      prisma.folder.findMany({
        where: { isDeleted: false },
        orderBy: { name: "asc" },
        take: 100,
        select: { id: true, name: true },
      }),
    ]);

    return jsonOk({
      folders: deletedFolders.map((f) => ({
        id: f.id,
        name: f.name,
        originalLocation: f.parent?.name ?? "Root Workspace",
        deletedBy: f.deletedBy?.name ?? "System",
        deletedAt: f.deletedAt?.toISOString() ?? null,
        scheduledPurgeAt: f.scheduledPurgeAt?.toISOString() ?? null,
      })),
      files: deletedFiles.map((f) => ({
        id: f.id,
        name: f.name,
        extension: f.extension,
        sizeBytes: Number(f.sizeBytes),
        originalLocation: f.folder?.name ?? "Root Workspace",
        deletedBy: f.deletedBy?.name ?? "System",
        deletedAt: f.deletedAt?.toISOString() ?? null,
        scheduledPurgeAt: f.scheduledPurgeAt?.toISOString() ?? null,
      })),
      restoreFolders: activeFolders,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const trashActionSchema = z.object({
  action: z.enum(["restore", "purge"]),
  items: z
    .array(
      z.object({
        type: z.enum(["FILE", "FOLDER"]),
        id: z.string().uuid(),
      }),
    )
    .min(1),
  targetFolderId: z.string().uuid().nullable().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { action, items, targetFolderId } = trashActionSchema.parse(body);

    if (action === "purge") {
      if (!ctx.isSuperAdmin && !hasSystemPermission(ctx, "trash.purge")) {
        throw new AuthorizationError(
          "Permanent deletion requires Super Admin or trash.purge permission.",
        );
      }

      const { adapter } = await getStorageProvider();

      for (const item of items) {
        if (item.type === "FILE") {
          await authorizeFile(ctx, item.id, "DELETE", { includeDeleted: true });
          const file = await prisma.file.findUnique({
            where: { id: item.id },
            include: { versions: { select: { storageKey: true } } },
          });
          if (file) {
            for (const v of file.versions) {
              await adapter.deleteObject(v.storageKey).catch(() => {});
            }
            await prisma.file.delete({ where: { id: file.id } });
          }
        } else {
          await authorizeFolder(ctx, item.id, "DELETE", { includeDeleted: true });
          const folder = await prisma.folder.findUnique({
            where: { id: item.id },
            select: { path: true },
          });
          if (folder) {
            const subtreeFiles = await prisma.file.findMany({
              where: {
                folder: {
                  OR: [{ id: item.id }, { path: { startsWith: `${folder.path}/` } }],
                },
              },
              include: { versions: { select: { storageKey: true } } },
            });
            for (const f of subtreeFiles) {
              for (const v of f.versions) {
                await adapter.deleteObject(v.storageKey).catch(() => {});
              }
              await prisma.file.delete({ where: { id: f.id } });
            }
            await prisma.folder.deleteMany({
              where: { path: { startsWith: `${folder.path}/` } },
            });
            await prisma.folder.delete({ where: { id: item.id } });
          }
        }
      }

      await recordAuditLog({
        actorId: user.id,
        action: "TRASH_PERMANENTLY_PURGED",
        resourceType: "SYSTEM",
        description: `Permanently purged ${items.length} item(s) from Trash`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return jsonOk({ message: `Permanently deleted ${items.length} item(s).` });
    }

    // Restore
    if (targetFolderId) {
      await authorizeFolder(ctx, targetFolderId, "UPLOAD");
    }

    for (const item of items) {
      if (item.type === "FILE") {
        await authorizeFile(ctx, item.id, "RESTORE", { includeDeleted: true });
        const f = await prisma.file.findUnique({ where: { id: item.id } });
        if (!f) continue;

        let restoreFolderId =
          targetFolderId !== undefined
            ? targetFolderId
            : f.originalFolderId ?? f.folderId;

        if (restoreFolderId) {
          const parentExists = await prisma.folder.findFirst({
            where: { id: restoreFolderId, isDeleted: false },
            select: { id: true },
          });
          if (!parentExists) restoreFolderId = null;
        }

        await prisma.file.update({
          where: { id: f.id },
          data: {
            isDeleted: false,
            deletedAt: null,
            deletedById: null,
            scheduledPurgeAt: null,
            folderId: restoreFolderId,
          },
        });
      } else {
        await authorizeFolder(ctx, item.id, "RESTORE", { includeDeleted: true });
        const folder = await prisma.folder.findUnique({
          where: { id: item.id },
        });
        if (!folder) continue;

        await prisma.$transaction([
          prisma.folder.updateMany({
            where: {
              OR: [{ id: folder.id }, { path: { startsWith: `${folder.path}/` } }],
            },
            data: {
              isDeleted: false,
              deletedAt: null,
              deletedById: null,
              scheduledPurgeAt: null,
            },
          }),
          prisma.file.updateMany({
            where: {
              folder: {
                OR: [{ id: folder.id }, { path: { startsWith: `${folder.path}/` } }],
              },
            },
            data: {
              isDeleted: false,
              deletedAt: null,
              deletedById: null,
              scheduledPurgeAt: null,
            },
          }),
        ]);
      }
    }

    await recordAuditLog({
      actorId: user.id,
      action: "TRASH_ITEMS_RESTORED",
      resourceType: "SYSTEM",
      description: `Restored ${items.length} item(s) from Trash`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: `Restored ${items.length} item(s).` });
  } catch (error) {
    return handleApiError(error);
  }
}
