import JSZip from "jszip";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError } from "@/lib/http/api-response";
import { authorizeFile } from "@/lib/permissions/evaluator";
import { getStorageProvider } from "@/lib/storage";

const bulkDownloadSchema = z.object({
  fileIds: z.array(z.string().uuid()).min(1).max(100),
});

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { fileIds } = bulkDownloadSchema.parse(body);

    const zip = new JSZip();
    const usedNames = new Set<string>();
    const downloadedNames: string[] = [];

    for (const fileId of fileIds) {
      await authorizeFile(ctx, fileId, "DOWNLOAD");
      const file = await prisma.file.findUnique({
        where: { id: fileId },
        select: { name: true, storageKey: true, storageProviderId: true },
      });
      if (!file) continue;
      const { adapter } = await getStorageProvider(file.storageProviderId ?? undefined);
      const buffer = await adapter.getObjectBuffer(file.storageKey);

      let archiveName = file.name;
      if (usedNames.has(archiveName)) {
        const dotIdx = archiveName.lastIndexOf(".");
        const base = dotIdx > 0 ? archiveName.slice(0, dotIdx) : archiveName;
        const ext = dotIdx > 0 ? archiveName.slice(dotIdx) : "";
        let counter = 1;
        while (usedNames.has(`${base} (${counter})${ext}`)) counter += 1;
        archiveName = `${base} (${counter})${ext}`;
      }
      usedNames.add(archiveName);
      downloadedNames.push(file.name);
      zip.file(archiveName, buffer);
    }

    if (downloadedNames.length === 0) {
      return jsonError("No downloadable files found.", 404);
    }

    const zipArrayBuffer = await zip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    await prisma.recentActivity.createMany({
      data: fileIds.map((fileId) => ({
        userId: user.id,
        fileId,
        actionType: "DOWNLOADED",
      })),
    });

    await recordAuditLog({
      actorId: user.id,
      action: "FILES_BULK_DOWNLOADED",
      resourceType: "FILE",
      description: `Bulk downloaded ${downloadedNames.length} file(s) as ZIP archive`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { fileIds },
    });

    const filename = `assets-${Date.now()}.zip`;
    return new NextResponse(Buffer.from(zipArrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
