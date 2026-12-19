import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import {
  authorizeFile,
  authorizeFolder,
} from "@/lib/permissions/evaluator";
import { listAccessibleFilesPage } from "@/lib/services/file-list-service";
import { getStorageProvider } from "@/lib/storage";
import {
  getStoragePolicy,
  generateStorageKey,
  sanitizeFilename,
} from "@/lib/storage/file-security";

export async function GET(request: NextRequest) {
  try {
    const { ctx } = await requireApiAuth();
    const sp = request.nextUrl.searchParams;

    const result = await listAccessibleFilesPage(ctx, {
      scope: sp.get("scope") || "all",
      search: sp.get("search") || "",
      extension: sp.get("extension") || "",
      folderId: sp.get("folderId") || "",
      sortBy: sp.get("sortBy") || "updatedAt",
      sortDir: sp.get("sortDir") === "asc" ? "asc" : "desc",
      page: Number(sp.get("page") || 1),
      pageSize: Number(sp.get("pageSize") || 15),
    });

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

const bulkSchema = z.object({
  action: z.enum(["delete", "move", "copy"]),
  fileIds: z.array(z.string().uuid()).min(1).max(100),
  targetFolderId: z.string().uuid().nullable().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { action, fileIds, targetFolderId } = bulkSchema.parse(body);

    if (action === "delete") {
      const policy = await getStoragePolicy();
      const now = new Date();
      const scheduledPurgeAt = new Date(
        now.getTime() + policy.trashRetentionDays * 24 * 60 * 60 * 1000,
      );

      for (const fileId of fileIds) {
        const { file } = await authorizeFile(ctx, fileId, "DELETE");
        await prisma.file.update({
          where: { id: fileId },
          data: {
            isDeleted: true,
            deletedAt: now,
            deletedById: user.id,
            scheduledPurgeAt,
            originalFolderId: file.folderId,
          },
        });
      }

      await recordAuditLog({
        actorId: user.id,
        action: "FILES_BULK_DELETED",
        resourceType: "FILE",
        description: `Moved ${fileIds.length} files to Trash`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { fileIds },
      });

      return jsonOk({ count: fileIds.length, action });
    }

    if (action === "move") {
      let destDeptId: string | null = null;
      if (targetFolderId) {
        const { folder } = await authorizeFolder(ctx, targetFolderId, "UPLOAD");
        destDeptId = folder.departmentId;
      }

      for (const fileId of fileIds) {
        await authorizeFile(ctx, fileId, "MOVE");
        await prisma.file.update({
          where: { id: fileId },
          data: {
            folderId: targetFolderId ?? null,
            ...(destDeptId ? { departmentId: destDeptId } : {}),
          },
        });
      }

      await recordAuditLog({
        actorId: user.id,
        action: "FILES_BULK_MOVED",
        resourceType: "FILE",
        description: `Moved ${fileIds.length} files`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { fileIds, targetFolderId },
      });

      return jsonOk({ count: fileIds.length, action });
    }

    // Copy
    let destDeptId: string | null = null;
    if (targetFolderId) {
      const { folder } = await authorizeFolder(ctx, targetFolderId, "UPLOAD");
      destDeptId = folder.departmentId;
    }

    const { adapter, providerId } = await getStorageProvider();
    for (const fileId of fileIds) {
      await authorizeFile(ctx, fileId, "COPY");
      const src = await prisma.file.findUnique({ where: { id: fileId } });
      if (!src) continue;
      const buf = await adapter.getObjectBuffer(src.storageKey);
      const newId = crypto.randomUUID();
      const newName =
        (targetFolderId ?? null) === src.folderId
          ? `${src.name.replace(/(\.[^.]+)?$/, "")} (Copy)${src.extension ? `.${src.extension}` : ""}`
          : src.name;
      const newKey = generateStorageKey({
        departmentId: destDeptId ?? src.departmentId,
        folderId: targetFolderId ?? null,
        fileId: newId,
        versionNumber: 1,
        sanitizedName: sanitizeFilename(newName),
      });
      await adapter.putObject({
        key: newKey,
        body: buf,
        contentType: src.mimeType,
      });
      await prisma.file.create({
        data: {
          id: newId,
          name: newName,
          extension: src.extension,
          mimeType: src.mimeType,
          detectedMimeType: src.detectedMimeType,
          sizeBytes: src.sizeBytes,
          checksumSha256: src.checksumSha256,
          storageKey: newKey,
          storageProviderId: providerId,
          folderId: targetFolderId ?? null,
          departmentId: destDeptId ?? src.departmentId,
          ownerId: user.id,
          currentVersionNumber: 1,
          description: src.description,
          versions: {
            create: {
              versionNumber: 1,
              storageKey: newKey,
              sizeBytes: src.sizeBytes,
              checksumSha256: src.checksumSha256,
              mimeType: src.mimeType,
              notes: `Copied from ${src.name}`,
              uploadedById: user.id,
            },
          },
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      action: "FILES_BULK_COPIED",
      resourceType: "FILE",
      description: `Copied ${fileIds.length} files`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { fileIds, targetFolderId },
    });

    return jsonOk({ count: fileIds.length, action });
  } catch (error) {
    return handleApiError(error);
  }
}
