export const DEFAULT_APP_NAME = "Asset Management";

export const DEFAULT_ALLOWED_EXTENSIONS = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "svg",
  "gif",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "csv",
  "txt",
  "zip",
  "rar",
  "mp4",
  "webm",
  "mp3",
  "wav",
] as const;

export const DANGEROUS_EXTENSIONS = new Set([
  "exe",
  "dll",
  "bat",
  "cmd",
  "sh",
  "ps1",
  "msi",
  "vbs",
  "js",
  "mjs",
  "cjs",
  "html",
  "htm",
  "php",
  "jsp",
  "asp",
  "aspx",
  "scr",
  "com",
  "pif",
]);

export const FOLDER_TOKEN_COLORS = [
  { key: "blue", label: "Blue", dotClass: "bg-accent-500", textClass: "text-accent-500", softBgClass: "bg-accent-500/15" },
  { key: "teal", label: "Teal", dotClass: "bg-chart-1", textClass: "text-chart-1-active", softBgClass: "bg-status-cyan-background" },
  { key: "lime", label: "Lime", dotClass: "bg-chart-2", textClass: "text-status-lime-text", softBgClass: "bg-status-lime-background" },
  { key: "pink", label: "Pink", dotClass: "bg-chart-3", textClass: "text-status-rose-text", softBgClass: "bg-status-rose-background" },
  { key: "purple", label: "Purple", dotClass: "bg-chart-5", textClass: "text-status-purple-text", softBgClass: "bg-status-purple-background" },
  { key: "orange", label: "Orange", dotClass: "bg-status-orange-text", textClass: "text-status-orange-text", softBgClass: "bg-status-orange-background" },
  { key: "neutral", label: "Neutral", dotClass: "bg-foreground-icon-secondary", textClass: "text-text-secondary", softBgClass: "bg-background-secondary-default" },
] as const;

export type FolderColorKey = (typeof FOLDER_TOKEN_COLORS)[number]["key"];

export const PERMISSION_ACTION_LIST = [
  "VIEW",
  "PREVIEW",
  "UPLOAD",
  "DOWNLOAD",
  "CREATE",
  "RENAME",
  "EDIT",
  "MOVE",
  "COPY",
  "DELETE",
  "RESTORE",
  "SHARE",
  "MANAGE_ACCESS",
] as const;

export type PermissionActionName = (typeof PERMISSION_ACTION_LIST)[number];

export const SYSTEM_ROLE_SLUGS = {
  SUPER_ADMIN: "super-admin",
  ADMIN: "admin",
  USER: "user",
} as const;

export const DEFAULT_TRASH_RETENTION_DAYS = 30;
export const DEFAULT_MAX_UPLOAD_MB = 250;
export const MAX_FOLDER_DEPTH = 32;
