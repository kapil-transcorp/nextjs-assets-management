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
  buildAccessibleFileWhere,
  evaluateFilePermissions,
} from "@/lib/permissions/evaluator";
import { getStorageProvider } from "@/lib/storage";
import {
  getStoragePolicy,
  generateStorageKey,
  sanitizeFilename,
} from "@/lib/storage/file-security";

export async function GET(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const sp = request.nextUrl.searchParams;

    const scope = sp.get("scope") || "all"; // all | my-files | recent | favorites
    const search = (sp.get("search") || "").trim();
    const extension = (sp.get("extension") || "").trim().toLowerCase();
    const folderId = sp.get("folderId") || "";
    const sortBy = sp.get("sortBy") || "updatedAt";
    const sortDir = sp.get("sortDir") === "asc" ? "asc" : "desc";
    const page = Math.max(1, Number(sp.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") || 15)));

    const permWhere = await buildAccessibleFileWhere(ctx);

    let scopeWhere: Record<string, unknown> = {};
    if (scope === "my-files") {
      scopeWhere = { ownerId: user.id };
    } else if (scope === "favorites") {
      scopeWhere = { favorites: { some: { userId: user.id } } };
    } else if (scope === "recent") {
      scopeWhere = { recentActivities: { some: { userId: user.id } } };
    }

    const searchWhere = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { description: { contains: search, mode: "insensitive" as const } },
            { extension: { contains: search, mode: "insensitive" as const } },
            {
              tags: {
                some: {
                  tag: { name: { contains: search, mode: "insensitive" as const } },
                },
              },
            },
          ],
        }
      : {};

    const where = {
      ...permWhere,
      ...scopeWhere,
      ...searchWhere,
      isDeleted: false,
      ...(extension ? { extension } : {}),
      ...(folderId ? { folderId } : {}),
    };

    const orderBy =
      sortBy === "name"
        ? { name: sortDir as "asc" | "desc" }
        : sortBy === "sizeBytes"
          ? { sizeBytes: sortDir as "asc" | "desc" }
          : sortBy === "createdAt"
            ? { createdAt: sortDir as "asc" | "desc" }
            : { updatedAt: sortDir as "asc" | "desc" };

    const [total, rawFiles] = await Promise.all([
      prisma.file.count({ where }),
      prisma.file.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          owner: { select: { id: true, name: true, email: true } },
          folder: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
          favorites: { where: { userId: user.id }, select: { id: true } },
          tags: { include: { tag: { select: { id: true, name: true, color: true } } } },
        },
      }),
    ]);

    const files = [];
    for (const f of rawFiles) {
      const evalRes = await evaluateFilePermissions(ctx, f.id);
      const accessStatus = f.ownerId === user.id ? "Owner" : "Workspace";

      files.push({
        id: f.id,
        name: f.name,
        extension: f.extension,
        mimeType: f.mimeType,
        sizeBytes: Number(f.sizeBytes),
        currentVersionNumber: f.currentVersionNumber,
        folderId: f.folder?.id ?? null,
        folderName: f.folder?.name ?? "Root",
        departmentId: f.department?.id ?? null,
        departmentName: f.department?.name ?? null,
        ownerId: f.owner.id,
        ownerName: f.owner.name,
        accessStatus,
        isFavorite: f.favorites.length > 0,
        tags: f.tags.map((t) => t.tag),
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
        allowedActions: [...evalRes.allowedActions],
      });
    }

    return jsonOk({
      files,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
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
