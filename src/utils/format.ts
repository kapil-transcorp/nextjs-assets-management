export function formatBytes(bytes: number | bigint, decimals = 1): string {
  const value = typeof bytes === "bigint" ? Number(bytes) : bytes;
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const k = 1024;
  const dm = Math.max(0, decimals);
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(Math.floor(Math.log(value) / Math.log(k)), sizes.length - 1);
  return `${parseFloat((value / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export function formatDate(
  date: Date | string | null | undefined,
  options: { format?: string; timeZone?: string; includeTime?: boolean } = {},
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";

  const { timeZone, includeTime = false } = options;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    ...(timeZone ? { timeZone } : {}),
  }).format(d);
}

export function formatRelativeTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";

  const diffSeconds = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

  if (abs < 60) return rtf.format(diffSeconds, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 2592000) return rtf.format(Math.round(diffSeconds / 86400), "day");
  if (abs < 31536000) return rtf.format(Math.round(diffSeconds / 2592000), "month");
  return rtf.format(Math.round(diffSeconds / 31536000), "year");
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx <= 0 || idx === filename.length - 1) return "";
  return filename.slice(idx + 1).toLowerCase();
}

export function getFileCategory(extension: string, mimeType?: string):
  | "pdf"
  | "image"
  | "video"
  | "audio"
  | "spreadsheet"
  | "document"
  | "presentation"
  | "archive"
  | "text"
  | "other" {
  const ext = extension.toLowerCase();
  if (ext === "pdf" || mimeType === "application/pdf") return "pdf";
  if (["jpg", "jpeg", "png", "webp", "svg", "gif"].includes(ext) || mimeType?.startsWith("image/")) return "image";
  if (["mp4", "webm"].includes(ext) || mimeType?.startsWith("video/")) return "video";
  if (["mp3", "wav"].includes(ext) || mimeType?.startsWith("audio/")) return "audio";
  if (["xls", "xlsx", "csv"].includes(ext)) return "spreadsheet";
  if (["doc", "docx"].includes(ext)) return "document";
  if (["ppt", "pptx"].includes(ext)) return "presentation";
  if (["zip", "rar"].includes(ext)) return "archive";
  if (["txt", "md", "json", "log"].includes(ext) || mimeType?.startsWith("text/")) return "text";
  return "other";
}
