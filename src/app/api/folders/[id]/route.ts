import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  authorizeFolder,
  evaluateFilePermissions,
  evaluateFolderPermissions,
} from "@/lib/permissions/evaluator";
import {
  createFolder,
  listAccessibleFolders,
  moveFolder,
  softDeleteFolderTree,
} from "@/lib/services/folder-service";
import { getStorageProvider } from "@/lib/storage";
import { generateStorageKey, sanitizeFilename } from "@/lib/storage/file-security";

const patchFolderSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(500).optional().nullable(),
  color: z.string().max(32).optional(),
  quotaBytes: z.number().int().positive().optional().nullable(),
  moveToParentId: z.string().uuid().nullable().optional(),
});

const copyFolderSchema = z.object({
  targetParentId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(120).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { ctx } = await requireApiAuth();
    const { id } = await context.params;
    const { allowedActions } = await authorizeFolder(ctx, id, "VIEW");

    const folder = await prisma.folder.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        department: { select: { id: true, name: true } },
        favorites: { where: { userId: ctx.userId }, select: { id: true } },
      },
    });

    if (!folder || folder.isDeleted) {
      return jsonError("Folder not found.", 404);
    }

    // Build ancestor breadcrumb trail
    const ancestorIds = folder.path.split("/").filter(Boolean);
    const ancestors = await prisma.folder.findMany({
      where: { id: { in: ancestorIds }, isDeleted: false },
      select: { id: true, name: true, depth: true },
      orderBy: { depth: "asc" },
    });

    const [subfolders, rawFiles, activity] = await Promise.all([
      listAccessibleFolders(ctx, { parentId: id }),
      prisma.file.findMany({
        where: { folderId: id, isDeleted: false },
        orderBy: { updatedAt: "desc" },
        include: {
          owner: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
          favorites: { where: { userId: ctx.userId }, select: { id: true } },
        },
      }),
      prisma.auditLog.findMany({
        where: { resourceType: "FOLDER", resourceId: id },
        orderBy: { createdAt: "desc" },
        take: 15,
        include: { actor: { select: { id: true, name: true } } },
      }),
    ]);

    const files = [];
    for (const f of rawFiles) {
      const evalFile = await evaluateFilePermissions(ctx, f.id);
      if (!evalFile.allowedActions.has("VIEW")) continue;
      files.push({
        id: f.id,
        name: f.name,
        extension: f.extension,
        mimeType: f.mimeType,
        sizeBytes: Number(f.sizeBytes),
        currentVersionNumber: f.currentVersionNumber,
        ownerName: f.owner.name,
        departmentName: f.department?.name ?? null,
        isFavorite: f.favorites.length > 0,
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
        allowedActions: [...evalFile.allowedActions],
      });
    }

    return jsonOk({
      folder: {
        id: folder.id,
        name: folder.name,
        description: folder.description,
        color: folder.color,
        parentId: folder.parentId,
        departmentId: folder.departmentId,
        departmentName: folder.department?.name ?? null,
        owner: folder.owner,
        quotaBytes: folder.quotaBytes ? Number(folder.quotaBytes) : null,
        isFavorite: folder.favorites.length > 0,
        createdAt: folder.createdAt.toISOString(),
        updatedAt: folder.updatedAt.toISOString(),
        allowedActions: [...allowedActions],
      },
      breadcrumbs: ancestors.map((a) => ({ id: a.id, name: a.name })),
      subfolders,
      files,
      activity: activity.map((a) => ({
        id: a.id,
        action: a.action,
        description: a.description,
        actorName: a.actor?.name ?? "System",
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;
    const body = await request.json();
    const input = patchFolderSchema.parse(body);

    const { folder, allowedActions } = await evaluateFolderPermissions(ctx, id);

    if (input.moveToParentId !== undefined) {
      await moveFolder(ctx, id, input.moveToParentId);
      await recordAuditLog({
        actorId: user.id,
        action: "FOLDER_MOVED",
        resourceType: "FOLDER",
        resourceId: id,
        description: `Moved folder "${folder.name}"`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        beforeValue: { parentId: folder.parentId },
        afterValue: { parentId: input.moveToParentId },
      });
    }

    if (input.name !== undefined && input.name !== folder.name) {
      if (!allowedActions.has("RENAME")) {
        return jsonError("Permission denied: cannot rename folder.", 403);
      }
    }

    if (
      (input.description !== undefined ||
        input.color !== undefined ||
        input.quotaBytes !== undefined) &&
      !allowedActions.has("EDIT") &&
      !allowedActions.has("RENAME")
    ) {
      return jsonError("Permission denied: cannot edit folder metadata.", 403);
    }

    const updated = await prisma.folder.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.quotaBytes !== undefined
          ? { quotaBytes: input.quotaBytes ? BigInt(input.quotaBytes) : null }
          : {}),
      },
    });

    if (input.name !== undefined || input.description !== undefined || input.color !== undefined) {
      await recordAuditLog({
        actorId: user.id,
        action: "FOLDER_UPDATED",
        resourceType: "FOLDER",
        resourceId: id,
        description: `Updated folder "${updated.name}"`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return jsonOk({
      folder: {
        ...updated,
        quotaBytes: updated.quotaBytes ? Number(updated.quotaBytes) : null,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;
    const body = await request.json();
    const input = copyFolderSchema.parse(body);

    const { folder } = await authorizeFolder(ctx, id, "COPY");
    const sourceMeta = await prisma.folder.findUnique({
      where: { id },
      select: { description: true, color: true, departmentId: true, parentId: true },
    });

    const targetParentId =
      input.targetParentId !== undefined
        ? input.targetParentId
        : sourceMeta?.parentId ?? null;

    const copiedRoot = await createFolder(ctx, {
      name: input.name || `${folder.name} (Copy)`,
      description: sourceMeta?.description,
      color: sourceMeta?.color,
      parentId: targetParentId,
      departmentId: sourceMeta?.departmentId,
    });

    // Copy files directly inside the source folder
    const files = await prisma.file.findMany({
      where: { folderId: id, isDeleted: false },
    });
    const { adapter, providerId } = await getStorageProvider();

    for (const srcFile of files) {
      const buf = await adapter.getObjectBuffer(srcFile.storageKey);
      const newFileId = crypto.randomUUID();
      const newKey = generateStorageKey({
        departmentId: copiedRoot.departmentId,
        folderId: copiedRoot.id,
        fileId: newFileId,
        versionNumber: 1,
        sanitizedName: sanitizeFilename(srcFile.name),
      });
      await adapter.putObject({
        key: newKey,
        body: buf,
        contentType: srcFile.mimeType,
      });
      await prisma.file.create({
        data: {
          id: newFileId,
          name: srcFile.name,
          extension: srcFile.extension,
          mimeType: srcFile.mimeType,
          detectedMimeType: srcFile.detectedMimeType,
          sizeBytes: srcFile.sizeBytes,
          checksumSha256: srcFile.checksumSha256,
          storageKey: newKey,
          storageProviderId: providerId,
          folderId: copiedRoot.id,
          departmentId: copiedRoot.departmentId,
          ownerId: user.id,
          currentVersionNumber: 1,
          description: srcFile.description,
          versions: {
            create: {
              versionNumber: 1,
              storageKey: newKey,
              sizeBytes: srcFile.sizeBytes,
              checksumSha256: srcFile.checksumSha256,
              mimeType: srcFile.mimeType,
              notes: `Copied from ${folder.name}`,
              uploadedById: user.id,
            },
          },
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      action: "FOLDER_COPIED",
      resourceType: "FOLDER",
      resourceId: copiedRoot.id,
      description: `Copied folder "${folder.name}" to "${copiedRoot.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ folder: copiedRoot }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;

    const result = await softDeleteFolderTree(ctx, id);

    await recordAuditLog({
      actorId: user.id,
      action: "FOLDER_DELETED",
      resourceType: "FOLDER",
      resourceId: id,
      description: `Moved folder and ${result.deletedFolders - 1} subfolders to Trash`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "Folder moved to Trash.", ...result });
  } catch (error) {
    return handleApiError(error);
  }
}
