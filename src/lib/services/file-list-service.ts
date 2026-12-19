import { prisma } from "@/lib/database/prisma";
import {
  buildAccessibleFileWhere,
  getAllowedFileActions,
  type UserSecurityContext,
} from "@/lib/permissions/evaluator";

export interface FileListRow {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  currentVersionNumber: number;
  folderId: string | null;
  folderName: string;
  departmentId: string | null;
  departmentName: string | null;
  ownerId: string;
  ownerName: string;
  accessStatus: string;
  isFavorite: boolean;
  tags: { id: string; name: string; color: string }[];
  createdAt: string;
  updatedAt: string;
  allowedActions: string[];
}

export interface FileListResult {
  files: FileListRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export async function listAccessibleFilesPage(
  ctx: UserSecurityContext,
  options: {
    scope?: string;
    search?: string;
    extension?: string;
    folderId?: string;
    sortBy?: string;
    sortDir?: "asc" | "desc";
    page?: number;
    pageSize?: number;
  } = {},
): Promise<FileListResult> {
  const scope = options.scope || "all";
  const search = (options.search || "").trim();
  const extension = (options.extension || "").trim().toLowerCase();
  const folderId = options.folderId || "";
  const sortBy = options.sortBy || "updatedAt";
  const sortDir: "asc" | "desc" = options.sortDir === "asc" ? "asc" : "desc";
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 15));

  const permWhere = await buildAccessibleFileWhere(ctx);

  let scopeWhere: Record<string, unknown> = {};
  if (scope === "my-files") {
    scopeWhere = { ownerId: ctx.userId };
  } else if (scope === "favorites") {
    scopeWhere = { favorites: { some: { userId: ctx.userId } } };
  } else if (scope === "recent") {
    scopeWhere = { recentActivities: { some: { userId: ctx.userId } } };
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
      ? { name: sortDir }
      : sortBy === "sizeBytes"
        ? { sizeBytes: sortDir }
        : sortBy === "createdAt"
          ? { createdAt: sortDir }
          : { updatedAt: sortDir };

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
        favorites: { where: { userId: ctx.userId }, select: { id: true } },
        tags: {
          include: { tag: { select: { id: true, name: true, color: true } } },
        },
      },
    }),
  ]);

  const files: FileListRow[] = rawFiles.map((f) => ({
    id: f.id,
    name: f.name,
    extension: f.extension,
    mimeType: f.mimeType,
    sizeBytes: Number(f.sizeBytes),
    currentVersionNumber: f.currentVersionNumber,
    folderId: f.folder?.id ?? null,
    folderName: f.folder?.name ?? "Root",
    departmentId: null,
    departmentName: null,
    ownerId: f.owner.id,
    ownerName: f.owner.name,
    accessStatus: f.ownerId === ctx.userId ? "Owner" : "Workspace",
    isFavorite: f.favorites.length > 0,
    tags: f.tags.map((t) => t.tag),
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
    allowedActions: getAllowedFileActions(ctx, f.ownerId),
  }));

  return {
    files,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}
