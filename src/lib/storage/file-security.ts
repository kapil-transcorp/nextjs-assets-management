import crypto from "node:crypto";
import path from "node:path";
import {
  DANGEROUS_EXTENSIONS,
  DEFAULT_ALLOWED_EXTENSIONS,
  DEFAULT_MAX_UPLOAD_MB,
} from "@/config/constants";
import { prisma } from "@/lib/database/prisma";
import { AuthorizationError } from "@/lib/permissions/evaluator";
import { getExtension } from "@/utils/format";

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_");
  const collapsed = base.replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return collapsed || `file-${Date.now()}`;
}

export function generateStorageKey(params: {
  departmentId?: string | null;
  folderId?: string | null;
  fileId: string;
  versionNumber: number;
  sanitizedName: string;
}): string {
  const scope = params.departmentId
    ? `dept-${params.departmentId}`
    : "org-shared";
  const folder = params.folderId ? `folder-${params.folderId}` : "root";
  return `${scope}/${folder}/${params.fileId}/v${params.versionNumber}-${params.sanitizedName}`;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function startsWithBytes(buf: Buffer, bytes: number[]): boolean {
  if (buf.length < bytes.length) return false;
  return bytes.every((b, idx) => buf[idx] === b);
}

export function inspectFileSignature(
  buffer: Buffer,
  extension: string,
  declaredMime: string,
): {
  valid: boolean;
  detectedMime: string;
  sanitizedBuffer?: Buffer;
  reason?: string;
} {
  const ext = extension.toLowerCase();

  // Reject Windows PE / ELF / Mach-O executables disguised with safe extensions
  if (
    startsWithBytes(buffer, [0x4d, 0x5a]) || // MZ
    startsWithBytes(buffer, [0x7f, 0x45, 0x4c, 0x46]) // \x7FELF
  ) {
    return {
      valid: false,
      detectedMime: "application/x-executable",
      reason: "Executable binary signatures are prohibited.",
    };
  }

  if (ext === "pdf") {
    if (!buffer.subarray(0, 8).toString("ascii").includes("%PDF-")) {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match PDF.",
      };
    }
    return { valid: true, detectedMime: "application/pdf" };
  }

  if (ext === "png") {
    if (!startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47])) {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match PNG.",
      };
    }
    return { valid: true, detectedMime: "image/png" };
  }

  if (ext === "jpg" || ext === "jpeg") {
    if (!startsWithBytes(buffer, [0xff, 0xd8, 0xff])) {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match JPEG.",
      };
    }
    return { valid: true, detectedMime: "image/jpeg" };
  }

  if (ext === "gif") {
    const head = buffer.subarray(0, 6).toString("ascii");
    if (!head.startsWith("GIF87a") && !head.startsWith("GIF89a")) {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match GIF.",
      };
    }
    return { valid: true, detectedMime: "image/gif" };
  }

  if (ext === "webp") {
    const riff = buffer.subarray(0, 4).toString("ascii");
    const webp = buffer.subarray(8, 12).toString("ascii");
    if (riff !== "RIFF" || webp !== "WEBP") {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match WEBP.",
      };
    }
    return { valid: true, detectedMime: "image/webp" };
  }

  if (ext === "svg") {
    const text = buffer.toString("utf8");
    if (!/<svg[\s>]/i.test(text)) {
      return {
        valid: false,
        detectedMime: "text/plain",
        reason: "Invalid SVG document.",
      };
    }
    // Strip dangerous scripts, foreignObject, and inline event handlers from SVG
    const cleaned = text
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
      .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, "")
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/javascript:/gi, "");
    return {
      valid: true,
      detectedMime: "image/svg+xml",
      sanitizedBuffer: Buffer.from(cleaned, "utf8"),
    };
  }

  if (["zip", "docx", "xlsx", "pptx"].includes(ext)) {
    if (!startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]) && !startsWithBytes(buffer, [0x50, 0x4b, 0x05, 0x06])) {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: `File signature does not match ${ext.toUpperCase()} archive container.`,
      };
    }
    return {
      valid: true,
      detectedMime: declaredMime || "application/zip",
    };
  }

  if (ext === "rar") {
    if (!startsWithBytes(buffer, [0x52, 0x61, 0x72, 0x21])) {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match RAR archive.",
      };
    }
    return { valid: true, detectedMime: "application/vnd.rar" };
  }

  if (ext === "wav") {
    const riff = buffer.subarray(0, 4).toString("ascii");
    const wave = buffer.subarray(8, 12).toString("ascii");
    if (riff !== "RIFF" || wave !== "WAVE") {
      return {
        valid: false,
        detectedMime: declaredMime || "application/octet-stream",
        reason: "File signature does not match WAV.",
      };
    }
    return { valid: true, detectedMime: "audio/wav" };
  }

  if (ext === "txt" || ext === "csv") {
    if (buffer.includes(0x00)) {
      return {
        valid: false,
        detectedMime: "application/octet-stream",
        reason: "Binary null bytes detected inside text/CSV file.",
      };
    }
    return {
      valid: true,
      detectedMime: ext === "csv" ? "text/csv" : "text/plain",
    };
  }

  return {
    valid: true,
    detectedMime: declaredMime || "application/octet-stream",
  };
}

export async function getStoragePolicy() {
  const setting = await prisma.systemSetting.findUnique({
    where: { key: "storage.policy" },
  });
  const val = (setting?.value as Record<string, unknown> | null) ?? {};
  const allowedExtensions = Array.isArray(val.allowedExtensions)
    ? val.allowedExtensions.map((e) => String(e).toLowerCase())
    : [...DEFAULT_ALLOWED_EXTENSIONS];
  const maxUploadSizeMb =
    typeof val.maxUploadSizeMb === "number"
      ? val.maxUploadSizeMb
      : Number(process.env.MAX_UPLOAD_SIZE_MB || DEFAULT_MAX_UPLOAD_MB);
  const trashRetentionDays =
    typeof val.trashRetentionDays === "number"
      ? val.trashRetentionDays
      : Number(process.env.TRASH_RETENTION_DAYS || 30);

  return {
    allowedExtensions,
    maxUploadSizeMb,
    maxUploadSizeBytes: maxUploadSizeMb * 1024 * 1024,
    trashRetentionDays,
  };
}

export async function validateUploadCandidate(params: {
  fileName: string;
  sizeBytes: number;
  declaredMime: string;
  buffer: Buffer;
}) {
  const sanitizedName = sanitizeFilename(params.fileName);
  const extension = getExtension(sanitizedName);

  if (!extension || DANGEROUS_EXTENSIONS.has(extension)) {
    throw new Error(`File extension ".${extension || "unknown"}" is prohibited.`);
  }

  const policy = await getStoragePolicy();
  if (!policy.allowedExtensions.includes(extension)) {
    throw new Error(
      `File type ".${extension}" is not in the organization allowlist.`,
    );
  }

  if (params.sizeBytes <= 0 || params.sizeBytes > policy.maxUploadSizeBytes) {
    throw new Error(
      `File size exceeds the ${policy.maxUploadSizeMb} MB limit.`,
    );
  }

  const sig = inspectFileSignature(
    params.buffer,
    extension,
    params.declaredMime,
  );
  if (!sig.valid) {
    throw new Error(sig.reason || "File failed signature verification.");
  }

  return {
    sanitizedName,
    extension,
    detectedMime: sig.detectedMime,
    finalBuffer: sig.sanitizedBuffer ?? params.buffer,
    policy,
  };
}

export async function assertQuotaAvailable(params: {
  userId: string;
  departmentId?: string | null;
  folderId?: string | null;
  incomingBytes: number;
}) {
  const incoming = BigInt(params.incomingBytes);

  // 1. Organization quota
  const orgQuota = await prisma.storageQuota.findFirst({
    where: { targetType: "ORGANIZATION", targetId: null },
  });
  if (orgQuota) {
    const used = await prisma.fileVersion.aggregate({ _sum: { sizeBytes: true } });
    const currentUsed = used._sum.sizeBytes ?? BigInt(0);
    if (currentUsed + incoming > orgQuota.limitBytes) {
      throw new AuthorizationError(
        "Organization storage quota exceeded. Contact your Super Admin.",
      );
    }
  }

  // 2. Department quota
  if (params.departmentId) {
    const dept = await prisma.department.findUnique({
      where: { id: params.departmentId },
      select: { name: true, quotaBytes: true },
    });
    if (dept?.quotaBytes) {
      const deptUsed = await prisma.fileVersion.aggregate({
        where: { file: { departmentId: params.departmentId } },
        _sum: { sizeBytes: true },
      });
      if ((deptUsed._sum.sizeBytes ?? BigInt(0)) + incoming > dept.quotaBytes) {
        throw new AuthorizationError(
          `Department "${dept.name}" storage quota exceeded.`,
        );
      }
    }
  }

  // 3. User quota
  const userQuota = await prisma.storageQuota.findFirst({
    where: { targetType: "USER", targetId: params.userId },
  });
  if (userQuota) {
    const userUsed = await prisma.fileVersion.aggregate({
      where: { file: { ownerId: params.userId } },
      _sum: { sizeBytes: true },
    });
    if ((userUsed._sum.sizeBytes ?? BigInt(0)) + incoming > userQuota.limitBytes) {
      throw new AuthorizationError("Your personal storage quota has been exceeded.");
    }
  }

  // 4. Folder quota
  if (params.folderId) {
    const folder = await prisma.folder.findUnique({
      where: { id: params.folderId },
      select: { name: true, quotaBytes: true },
    });
    if (folder?.quotaBytes) {
      const folderUsed = await prisma.fileVersion.aggregate({
        where: { file: { folderId: params.folderId } },
        _sum: { sizeBytes: true },
      });
      if ((folderUsed._sum.sizeBytes ?? BigInt(0)) + incoming > folder.quotaBytes) {
        throw new AuthorizationError(
          `Folder "${folder.name}" storage quota has been exceeded.`,
        );
      }
    }
  }
}
