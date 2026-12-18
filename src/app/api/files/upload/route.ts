import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { authorizeFolder } from "@/lib/permissions/evaluator";
import { createFolder } from "@/lib/services/folder-service";
import { getStorageProvider } from "@/lib/storage";
import {
  assertQuotaAvailable,
  computeSha256,
  generateStorageKey,
  sanitizeFilename,
  validateUploadCandidate,
} from "@/lib/storage/file-security";

type ConflictStrategy = "ask" | "skip" | "keep-both" | "replace" | "new-version";

async function ensureNestedPath(
  ctx: Parameters<typeof authorizeFolder>[0],
  baseFolderId: string | null,
  relativeDirSegments: string[],
  departmentId: string | null,
): Promise<string | null> {
  let currentParentId = baseFolderId;
  for (const rawSeg of relativeDirSegments) {
    const segName = sanitizeFilename(rawSeg);
    if (!segName) continue;
    const existing = await prisma.folder.findFirst({
      where: {
        parentId: currentParentId,
        name: segName,
        isDeleted: false,
      },
      select: { id: true },
    });
    if (existing) {
      await authorizeFolder(ctx, existing.id, "UPLOAD");
      currentParentId = existing.id;
    } else {
      const created = await createFolder(ctx, {
        name: segName,
        parentId: currentParentId,
        departmentId,
      });
      currentParentId = created.id;
    }
  }
  return currentParentId;
}

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return jsonError("No file provided in upload payload.", 400);
    }

    const folderIdRaw = formData.get("folderId");
    const baseFolderId =
      typeof folderIdRaw === "string" && folderIdRaw.trim()
        ? folderIdRaw.trim()
        : null;

    const departmentIdRaw = formData.get("departmentId");
    let departmentId =
      typeof departmentIdRaw === "string" && departmentIdRaw.trim()
        ? departmentIdRaw.trim()
        : null;

    const conflictStrategy = (
      (formData.get("conflictStrategy") as ConflictStrategy | null) || "keep-both"
    );
    const relativePathRaw = formData.get("relativePath");
    const notesRaw = formData.get("notes");
    const versionNotes =
      typeof notesRaw === "string" && notesRaw.trim() ? notesRaw.trim() : null;

    if (baseFolderId) {
      const { folder } = await authorizeFolder(ctx, baseFolderId, "UPLOAD");
      if (!departmentId) {
        departmentId = folder.departmentId;
      }
    }

    // Handle browser folder uploads (webkitRelativePath: "Dir/Subdir/file.pdf")
    let targetFolderId = baseFolderId;
    if (typeof relativePathRaw === "string" && relativePathRaw.includes("/")) {
      const parts = relativePathRaw.split("/").filter(Boolean);
      if (parts.length > 1) {
        const dirSegments = parts.slice(0, -1);
        targetFolderId = await ensureNestedPath(
          ctx,
          baseFolderId,
          dirSegments,
          departmentId,
        );
      }
    }

    const rawBuffer = Buffer.from(await fileEntry.arrayBuffer());
    const validated = await validateUploadCandidate({
      fileName: fileEntry.name,
      sizeBytes: rawBuffer.byteLength,
      declaredMime: fileEntry.type || "application/octet-stream",
      buffer: rawBuffer,
    });

    await assertQuotaAvailable({
      userId: user.id,
      departmentId,
      folderId: targetFolderId,
      incomingBytes: validated.finalBuffer.byteLength,
    });

    // Check duplicate in destination folder
    let finalName = validated.sanitizedName;
    const existingDuplicate = await prisma.file.findFirst({
      where: {
        folderId: targetFolderId,
        name: finalName,
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
        currentVersionNumber: true,
        storageKey: true,
      },
    });

    if (existingDuplicate) {
      if (conflictStrategy === "ask") {
        return jsonError(
          `A file named "${finalName}" already exists in this location.`,
          409,
          { duplicateFileId: existingDuplicate.id, fileName: finalName },
        );
      }
      if (conflictStrategy === "skip") {
        return jsonOk({
          skipped: true,
          reason: "Duplicate file skipped per user choice.",
          existingFileId: existingDuplicate.id,
        });
      }
      if (conflictStrategy === "keep-both") {
        const dotIdx = finalName.lastIndexOf(".");
        const stem = dotIdx > 0 ? finalName.slice(0, dotIdx) : finalName;
        const ext = dotIdx > 0 ? finalName.slice(dotIdx) : "";
        let counter = 1;
        while (true) {
          const candidate = `${stem} (${counter})${ext}`;
          const clash = await prisma.file.findFirst({
            where: { folderId: targetFolderId, name: candidate, isDeleted: false },
            select: { id: true },
          });
          if (!clash) {
            finalName = candidate;
            break;
          }
          counter += 1;
        }
      }
    }

    const { adapter, providerId } = await getStorageProvider();
    const sha256 = computeSha256(validated.finalBuffer);
    const metadataJson = {
      originalName: fileEntry.name,
      declaredMime: fileEntry.type || "application/octet-stream",
      detectedMime: validated.detectedMime,
      sha256,
    };

    if (
      existingDuplicate &&
      (conflictStrategy === "replace" || conflictStrategy === "new-version")
    ) {
      const nextVersion = existingDuplicate.currentVersionNumber + 1;
      const storageKey = generateStorageKey({
        departmentId,
        folderId: targetFolderId,
        fileId: existingDuplicate.id,
        versionNumber: nextVersion,
        sanitizedName: finalName,
      });

      await adapter.putObject({
        key: storageKey,
        body: validated.finalBuffer,
        contentType: validated.detectedMime,
      });

      const updatedFile = await prisma.$transaction(async (tx) => {
        await tx.fileVersion.create({
          data: {
            fileId: existingDuplicate.id,
            versionNumber: nextVersion,
            storageKey,
            sizeBytes: BigInt(validated.finalBuffer.byteLength),
            checksumSha256: sha256,
            mimeType: validated.detectedMime,
            notes:
              versionNotes ||
              (conflictStrategy === "replace"
                ? "Replaced existing file"
                : "Uploaded new version"),
            metadata: metadataJson,
            uploadedById: user.id,
          },
        });

        const updated = await tx.file.update({
          where: { id: existingDuplicate.id },
          data: {
            extension: validated.extension,
            mimeType: validated.detectedMime,
            detectedMimeType: validated.detectedMime,
            sizeBytes: BigInt(validated.finalBuffer.byteLength),
            checksumSha256: sha256,
            storageKey,
            storageProviderId: providerId,
            currentVersionNumber: nextVersion,
            metadata: metadataJson,
          },
        });

        await tx.recentActivity.create({
          data: {
            userId: user.id,
            fileId: existingDuplicate.id,
            actionType: "UPLOADED",
          },
        });

        return updated;
      });

      await recordAuditLog({
        actorId: user.id,
        action: "FILE_VERSION_UPLOADED",
        resourceType: "FILE",
        resourceId: updatedFile.id,
        description: `Uploaded version ${nextVersion} of "${updatedFile.name}"`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return jsonOk(
        {
          file: {
            id: updatedFile.id,
            name: updatedFile.name,
            sizeBytes: Number(updatedFile.sizeBytes),
            versionNumber: updatedFile.currentVersionNumber,
          },
        },
        201,
      );
    }

    const fileId = crypto.randomUUID();
    const storageKey = generateStorageKey({
      departmentId,
      folderId: targetFolderId,
      fileId,
      versionNumber: 1,
      sanitizedName: finalName,
    });

    await adapter.putObject({
      key: storageKey,
      body: validated.finalBuffer,
      contentType: validated.detectedMime,
    });

    const createdFile = await prisma.$transaction(async (tx) => {
      const f = await tx.file.create({
        data: {
          id: fileId,
          name: finalName,
          extension: validated.extension,
          mimeType: validated.detectedMime,
          detectedMimeType: validated.detectedMime,
          sizeBytes: BigInt(validated.finalBuffer.byteLength),
          checksumSha256: sha256,
          storageKey,
          storageProviderId: providerId,
          folderId: targetFolderId,
          departmentId,
          ownerId: user.id,
          currentVersionNumber: 1,
          quarantineStatus: "CLEAN",
          metadata: metadataJson,
          versions: {
            create: {
              versionNumber: 1,
              storageKey,
              sizeBytes: BigInt(validated.finalBuffer.byteLength),
              checksumSha256: sha256,
              mimeType: validated.detectedMime,
              notes: versionNotes || "Initial upload",
              metadata: metadataJson,
              uploadedById: user.id,
            },
          },
        },
      });

      await tx.recentActivity.create({
        data: {
          userId: user.id,
          fileId: f.id,
          actionType: "UPLOADED",
        },
      });

      return f;
    });

    await recordAuditLog({
      actorId: user.id,
      action: "FILE_UPLOADED",
      resourceType: "FILE",
      resourceId: createdFile.id,
      description: `Uploaded "${createdFile.name}" (${createdFile.sizeBytes} bytes)`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterValue: {
        name: createdFile.name,
        folderId: createdFile.folderId,
        extension: createdFile.extension,
      },
    });

    return jsonOk(
      {
        file: {
          id: createdFile.id,
          name: createdFile.name,
          sizeBytes: Number(createdFile.sizeBytes),
          versionNumber: 1,
        },
      },
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
