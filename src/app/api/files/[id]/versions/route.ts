import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { authorizeFile } from "@/lib/permissions/evaluator";
import { getStorageProvider } from "@/lib/storage";
import {
  assertQuotaAvailable,
  computeSha256,
  generateStorageKey,
  validateUploadCandidate,
} from "@/lib/storage/file-security";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;

    const contentType = request.headers.get("content-type") || "";

    // Branch 1: Restore an earlier version (creates a new current version without destroying history)
    if (contentType.includes("application/json")) {
      await authorizeFile(ctx, id, "RESTORE");
      const body = await request.json();
      const versionNumber = Number(body.versionNumber);
      if (!Number.isInteger(versionNumber) || versionNumber < 1) {
        return jsonError("Invalid version number.", 400);
      }

      const [file, targetVersion] = await Promise.all([
        prisma.file.findUnique({ where: { id } }),
        prisma.fileVersion.findUnique({
          where: { fileId_versionNumber: { fileId: id, versionNumber } },
        }),
      ]);

      if (!file || !targetVersion) {
        return jsonError("File or target version not found.", 404);
      }

      await assertQuotaAvailable({
        userId: user.id,
        departmentId: file.departmentId,
        folderId: file.folderId,
        incomingBytes: Number(targetVersion.sizeBytes),
      });

      const { adapter, providerId } = await getStorageProvider(
        file.storageProviderId,
      );
      const buf = await adapter.getObjectBuffer(targetVersion.storageKey);
      const nextVersion = file.currentVersionNumber + 1;
      const newKey = generateStorageKey({
        departmentId: file.departmentId,
        folderId: file.folderId,
        fileId: file.id,
        versionNumber: nextVersion,
        sanitizedName: file.name,
      });

      await adapter.putObject({
        key: newKey,
        body: buf,
        contentType: targetVersion.mimeType,
      });

      await prisma.$transaction([
        prisma.fileVersion.create({
          data: {
            fileId: file.id,
            versionNumber: nextVersion,
            storageKey: newKey,
            sizeBytes: targetVersion.sizeBytes,
            checksumSha256: targetVersion.checksumSha256,
            mimeType: targetVersion.mimeType,
            notes: `Restored from version v${versionNumber}`,
            metadata: targetVersion.metadata ?? undefined,
            uploadedById: user.id,
          },
        }),
        prisma.file.update({
          where: { id: file.id },
          data: {
            storageKey: newKey,
            storageProviderId: providerId,
            sizeBytes: targetVersion.sizeBytes,
            checksumSha256: targetVersion.checksumSha256,
            mimeType: targetVersion.mimeType,
            currentVersionNumber: nextVersion,
          },
        }),
      ]);

      await recordAuditLog({
        actorId: user.id,
        action: "FILE_VERSION_RESTORED",
        resourceType: "FILE",
        resourceId: file.id,
        description: `Restored "${file.name}" from v${versionNumber} as v${nextVersion}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return jsonOk({
        message: `Restored v${versionNumber} as v${nextVersion}.`,
        versionNumber: nextVersion,
      });
    }

    // Branch 2: Upload a new version via multipart/form-data
    await authorizeFile(ctx, id, "EDIT");
    const file = await prisma.file.findUnique({ where: { id } });
    if (!file || file.isDeleted) {
      return jsonError("File not found.", 404);
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return jsonError("No file provided.", 400);
    }
    const notes = String(formData.get("notes") || "").trim() || null;

    const rawBuffer = Buffer.from(await fileEntry.arrayBuffer());
    const validated = await validateUploadCandidate({
      fileName: fileEntry.name,
      sizeBytes: rawBuffer.byteLength,
      declaredMime: fileEntry.type || "application/octet-stream",
      buffer: rawBuffer,
    });

    await assertQuotaAvailable({
      userId: user.id,
      departmentId: file.departmentId,
      folderId: file.folderId,
      incomingBytes: validated.finalBuffer.byteLength,
    });

    const nextVersion = file.currentVersionNumber + 1;
    const sha256 = computeSha256(validated.finalBuffer);
    const storageKey = generateStorageKey({
      departmentId: file.departmentId,
      folderId: file.folderId,
      fileId: file.id,
      versionNumber: nextVersion,
      sanitizedName: file.name,
    });

    const { adapter, providerId } = await getStorageProvider(
      file.storageProviderId,
    );
    await adapter.putObject({
      key: storageKey,
      body: validated.finalBuffer,
      contentType: validated.detectedMime,
    });

    const metadataJson = {
      originalName: fileEntry.name,
      detectedMime: validated.detectedMime,
      sha256,
    };

    await prisma.$transaction([
      prisma.fileVersion.create({
        data: {
          fileId: file.id,
          versionNumber: nextVersion,
          storageKey,
          sizeBytes: BigInt(validated.finalBuffer.byteLength),
          checksumSha256: sha256,
          mimeType: validated.detectedMime,
          notes: notes || `Version ${nextVersion}`,
          metadata: metadataJson,
          uploadedById: user.id,
        },
      }),
      prisma.file.update({
        where: { id: file.id },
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
      }),
    ]);

    await recordAuditLog({
      actorId: user.id,
      action: "FILE_VERSION_UPLOADED",
      resourceType: "FILE",
      resourceId: file.id,
      description: `Uploaded v${nextVersion} for "${file.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return jsonOk(
      {
        message: `Uploaded version v${nextVersion}.`,
        versionNumber: nextVersion,
      },
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
