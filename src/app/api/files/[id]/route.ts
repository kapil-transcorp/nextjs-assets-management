import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import {
  authorizeFile,
  authorizeFolder,
  evaluateFilePermissions,
} from "@/lib/permissions/evaluator";
import { getStoragePolicy, sanitizeFilename } from "@/lib/storage/file-security";

const patchFileSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  moveToFolderId: z.string().uuid().nullable().optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const { id } = await context.params;
    const { allowedActions } = await authorizeFile(ctx, id, "VIEW");

    const file = await prisma.file.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        folder: { select: { id: true, name: true, path: true } },
        department: { select: { id: true, name: true } },
        favorites: { where: { userId: user.id }, select: { id: true } },
        tags: { include: { tag: true } },
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            uploadedBy: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    if (!file || file.isDeleted) {
      return jsonError("File not found.", 404);
    }

    // Sibling file navigation for Prev/Next in previewer
    const siblings = await prisma.file.findMany({
      where: { folderId: file.folderId, isDeleted: false },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    });
    const idx = siblings.findIndex((s) => s.id === file.id);
    const prevFileId = idx > 0 ? siblings[idx - 1].id : null;
    const nextFileId =
      idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1].id : null;

    return jsonOk({
      file: {
        id: file.id,
        name: file.name,
        extension: file.extension,
        mimeType: file.mimeType,
        detectedMimeType: file.detectedMimeType,
        sizeBytes: Number(file.sizeBytes),
        checksumSha256: file.checksumSha256,
        currentVersionNumber: file.currentVersionNumber,
        description: file.description,
        metadata: file.metadata,
        quarantineStatus: file.quarantineStatus,
        folder: file.folder,
        department: file.department,
        owner: file.owner,
        isFavorite: file.favorites.length > 0,
        tags: file.tags.map((t) => t.tag.name),
        createdAt: file.createdAt.toISOString(),
        updatedAt: file.updatedAt.toISOString(),
        allowedActions: [...allowedActions],
        prevFileId,
        nextFileId,
        versions: file.versions.map((v) => ({
          id: v.id,
          versionNumber: v.versionNumber,
          sizeBytes: Number(v.sizeBytes),
          checksumSha256: v.checksumSha256,
          mimeType: v.mimeType,
          notes: v.notes,
          metadata: v.metadata,
          uploadedBy: v.uploadedBy,
          createdAt: v.createdAt.toISOString(),
        })),
      },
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
    const input = patchFileSchema.parse(body);

    const { file, allowedActions } = await evaluateFilePermissions(ctx, id);

    if (input.name !== undefined && input.name !== file.name) {
      if (!allowedActions.has("RENAME")) {
        return jsonError("Permission denied: cannot rename file.", 403);
      }
    }

    if (
      (input.description !== undefined || input.tags !== undefined) &&
      !allowedActions.has("EDIT")
    ) {
      return jsonError("Permission denied: cannot edit metadata.", 403);
    }

    let nextDeptId: string | undefined;
    if (input.moveToFolderId !== undefined) {
      if (!allowedActions.has("MOVE")) {
        return jsonError("Permission denied: cannot move file.", 403);
      }
      if (input.moveToFolderId) {
        const { folder } = await authorizeFolder(
          ctx,
          input.moveToFolderId,
          "UPLOAD",
        );
        if (folder.departmentId) nextDeptId = folder.departmentId;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (input.tags !== undefined) {
        await tx.fileTag.deleteMany({ where: { fileId: id } });
        for (const rawTag of input.tags) {
          const clean = rawTag.trim().toLowerCase();
          if (!clean) continue;
          const tag = await tx.tag.upsert({
            where: { name: clean },
            update: {},
            create: { name: clean },
          });
          await tx.fileTag.create({
            data: { fileId: id, tagId: tag.id },
          });
        }
      }

      return tx.file.update({
        where: { id },
        data: {
          ...(input.name !== undefined
            ? { name: sanitizeFilename(input.name) }
            : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.moveToFolderId !== undefined
            ? { folderId: input.moveToFolderId }
            : {}),
          ...(nextDeptId !== undefined ? { departmentId: nextDeptId } : {}),
        },
      });
    });

    await recordAuditLog({
      actorId: user.id,
      action:
        input.moveToFolderId !== undefined
          ? "FILE_MOVED"
          : input.name !== undefined && input.name !== file.name
            ? "FILE_RENAMED"
            : "FILE_METADATA_UPDATED",
      resourceType: "FILE",
      resourceId: id,
      description: `Updated file "${updated.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      beforeValue: { name: file.name, folderId: file.folderId },
      afterValue: { name: updated.name, folderId: updated.folderId },
    });

    return jsonOk({
      file: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        folderId: updated.folderId,
      },
    });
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
    const { file } = await authorizeFile(ctx, id, "DELETE");

    const policy = await getStoragePolicy();
    const now = new Date();
    const scheduledPurgeAt = new Date(
      now.getTime() + policy.trashRetentionDays * 24 * 60 * 60 * 1000,
    );

    await prisma.file.update({
      where: { id },
      data: {
        isDeleted: true,
        deletedAt: now,
        deletedById: user.id,
        scheduledPurgeAt,
        originalFolderId: file.folderId,
      },
    });

    await recordAuditLog({
      actorId: user.id,
      action: "FILE_DELETED",
      resourceType: "FILE",
      resourceId: id,
      description: `Moved file "${file.name}" to Trash`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk({ message: "File moved to Trash." });
  } catch (error) {
    return handleApiError(error);
  }
}
