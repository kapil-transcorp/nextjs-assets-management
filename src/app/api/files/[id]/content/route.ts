import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { authorizeFile } from "@/lib/permissions/evaluator";
import { getStorageProvider } from "@/lib/storage";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const { id } = await context.params;
    const sp = request.nextUrl.searchParams;
    const inline = sp.get("inline") === "1";
    const parsed = sp.get("parsed") === "1";
    const versionParam = sp.get("version");

    await authorizeFile(ctx, id, inline ? "PREVIEW" : "DOWNLOAD");

    const file = await prisma.file.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        extension: true,
        mimeType: true,
        storageKey: true,
        storageProviderId: true,
        currentVersionNumber: true,
        quarantineStatus: true,
        isDeleted: true,
      },
    });

    if (!file || file.isDeleted) {
      return jsonError("File not found.", 404);
    }

    if (file.quarantineStatus === "QUARANTINED") {
      return jsonError(
        "Access blocked: this file is quarantined pending security review.",
        403,
      );
    }

    let storageKey = file.storageKey;
    let mimeType = file.mimeType;

    if (versionParam) {
      const versionNumber = Number(versionParam);
      const version = await prisma.fileVersion.findUnique({
        where: { fileId_versionNumber: { fileId: id, versionNumber } },
      });
      if (!version) {
        return jsonError("Requested file version not found.", 404);
      }
      storageKey = version.storageKey;
      mimeType = version.mimeType;
    }

    const { adapter } = await getStorageProvider(file.storageProviderId);

    // Record view / download activity
    await prisma.recentActivity.create({
      data: {
        userId: user.id,
        fileId: file.id,
        actionType: inline ? "VIEWED" : "DOWNLOADED",
      },
    });

    await recordAuditLog({
      actorId: user.id,
      action: inline ? "FILE_PREVIEWED" : "FILE_DOWNLOADED",
      resourceType: "FILE",
      resourceId: file.id,
      description: `${inline ? "Previewed" : "Downloaded"} "${file.name}"${versionParam ? ` (v${versionParam})` : ""}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    // Safe server-side local parsing for text, CSV, XLSX, DOCX previews (never sent to external services)
    if (parsed) {
      const buf = await adapter.getObjectBuffer(storageKey);
      const ext = file.extension.toLowerCase();

      if (ext === "txt" || ext === "md" || ext === "json" || ext === "log") {
        return jsonOk({
          kind: "text",
          content: buf.toString("utf8").slice(0, 500_000),
        });
      }

      if (ext === "csv") {
        const text = buf.toString("utf8");
        const rows = text
          .split(/\r?\n/)
          .filter((l) => l.length > 0)
          .slice(0, 300)
          .map((line) => line.split(",").map((cell) => cell.replace(/^"|"$/g, "")));
        return jsonOk({ kind: "table", sheets: [{ name: "CSV", rows }] });
      }

      if (ext === "xlsx") {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf as never);
        const sheets = wb.worksheets.slice(0, 5).map((ws) => {
          const rows: string[][] = [];
          ws.eachRow({ includeEmpty: false }, (row, rowIdx) => {
            if (rowIdx > 250) return;
            const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
            rows.push(vals.map((v) => (v === null || v === undefined ? "" : String(v))));
          });
          return { name: ws.name, rows };
        });
        return jsonOk({ kind: "table", sheets });
      }

      if (ext === "docx") {
        const result = await mammoth.extractRawText({ buffer: buf });
        return jsonOk({
          kind: "text",
          content: result.value.slice(0, 500_000),
        });
      }

      return jsonOk({ kind: "unsupported" });
    }

    // For S3 storage, issue a short-lived signed URL redirect if downloading directly
    if (adapter.type === "S3" && !inline) {
      const signedUrl = await adapter.getSignedDownloadUrl({
        key: storageKey,
        fileName: file.name,
        mimeType,
        inline: false,
      });
      if (signedUrl) {
        return NextResponse.redirect(signedUrl);
      }
    }

    const { stream, contentLength } = await adapter.getObjectStream(storageKey);
    const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
    const safeFileName = file.name.replace(/["\\\r\n]/g, "_");

    const headers = new Headers();
    headers.set("Content-Type", mimeType || "application/octet-stream");
    if (contentLength !== undefined) {
      headers.set("Content-Length", String(contentLength));
    }
    headers.set(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="${safeFileName}"`,
    );
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cache-Control", "private, no-store, max-age=0");

    // Prevent script execution if SVG or active content is viewed inline
    if (file.extension.toLowerCase() === "svg" || mimeType.includes("svg")) {
      headers.set("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
    }

    return new NextResponse(webStream, { status: 200, headers });
  } catch (error) {
    return handleApiError(error);
  }
}
