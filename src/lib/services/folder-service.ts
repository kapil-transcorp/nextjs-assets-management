import { MAX_FOLDER_DEPTH } from "@/config/constants";
import { prisma } from "@/lib/database/prisma";
import {
  authorizeFolder,
  buildAccessibleFolderWhere,
  getAllowedFolderActions,
  type UserSecurityContext,
} from "@/lib/permissions/evaluator";
import { getStoragePolicy } from "@/lib/storage/file-security";

export interface FolderSummary {
  id: string;
  name: string;
  description: string | null;
  color: string;
  parentId: string | null;
  departmentId: string | null;
  departmentName: string | null;
  ownerId: string;
  ownerName: string;
  quotaBytes: number | null;
  totalFiles: number;
  totalSubfolders: number;
  totalStorageBytes: number;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  allowedActions: string[];
}

export async function listAccessibleFolders(
  ctx: UserSecurityContext,
  options: {
    parentId?: string | null;
    search?: string;
    sortBy?: "name" | "updatedAt" | "size";
    sortDir?: "asc" | "desc";
    tree?: boolean;
  } = {},
): Promise<FolderSummary[]> {
  const permWhere = await buildAccessibleFolderWhere(ctx);

  const folders = await prisma.folder.findMany({
    where: {
      ...permWhere,
      isDeleted: false,
      ...(options.tree
        ? {}
        : options.parentId !== undefined
          ? { parentId: options.parentId }
          : {}),
      ...(options.search
        ? {
            OR: [
              { name: { contains: options.search, mode: "insensitive" } },
              { description: { contains: options.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy:
      options.sortBy === "updatedAt"
        ? { updatedAt: options.sortDir ?? "desc" }
        : { name: options.sortDir ?? "asc" },
    include: {
      owner: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      favorites: {
        where: { userId: ctx.userId },
        select: { id: true },
      },
      _count: {
        select: {
          files: { where: { isDeleted: false } },
          children: { where: { isDeleted: false } },
        },
      },
    },
  });

  const folderIds = folders.map((f) => f.id);
  const sizeSums =
    folderIds.length > 0
      ? await prisma.file.groupBy({
          by: ["folderId"],
          where: { folderId: { in: folderIds }, isDeleted: false },
          _sum: { sizeBytes: true },
        })
      : [];
  const sizeByFolderId = new Map<string, number>();
  for (const row of sizeSums) {
    if (row.folderId) {
      sizeByFolderId.set(row.folderId, Number(row._sum.sizeBytes ?? 0));
    }
  }

  const results: FolderSummary[] = [];
  for (const f of folders) {
    const allowedActions = getAllowedFolderActions(ctx, f.ownerId);
    const totalStorageBytes = sizeByFolderId.get(f.id) ?? 0;

    results.push({
      id: f.id,
      name: f.name,
      description: f.description,
      color: f.color,
      parentId: f.parentId,
      departmentId: f.departmentId,
      departmentName: f.department?.name ?? null,
      ownerId: f.ownerId,
      ownerName: f.owner.name,
      quotaBytes: f.quotaBytes ? Number(f.quotaBytes) : null,
      totalFiles: f._count.files,
      totalSubfolders: f._count.children,
      totalStorageBytes,
      isFavorite: f.favorites.length > 0,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
      allowedActions,
    });
  }

  if (options.sortBy === "size") {
    results.sort((a, b) =>
      options.sortDir === "asc"
        ? a.totalStorageBytes - b.totalStorageBytes
        : b.totalStorageBytes - a.totalStorageBytes,
    );
  }

  return results;
}

export async function createFolder(
  ctx: UserSecurityContext,
  input: {
    name: string;
    description?: string | null;
    color?: string;
    parentId?: string | null;
    departmentId?: string | null;
    quotaBytes?: number | null;
  },
) {
  let parentPath = "";
  let depth = 0;
  let inheritedDepartmentId = input.departmentId ?? null;

  if (input.parentId) {
    await authorizeFolder(ctx, input.parentId, "CREATE");
    const parent = await prisma.folder.findUnique({
      where: { id: input.parentId },
      select: { id: true, path: true, depth: true, departmentId: true },
    });
    if (!parent) throw new Error("Parent folder not found.");
    if (parent.depth + 1 > MAX_FOLDER_DEPTH) {
      throw new Error(`Maximum folder nesting depth (${MAX_FOLDER_DEPTH}) reached.`);
    }
    parentPath = parent.path;
    depth = parent.depth + 1;
    if (!inheritedDepartmentId) {
      inheritedDepartmentId = parent.departmentId;
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const folder = await tx.folder.create({
      data: {
        name: input.name.trim(),
        description: input.description?.trim() || null,
        color: input.color || "blue",
        parentId: input.parentId ?? null,
        departmentId: inheritedDepartmentId,
        ownerId: ctx.userId,
        depth,
        quotaBytes:
          input.quotaBytes !== undefined && input.quotaBytes !== null
            ? BigInt(input.quotaBytes)
            : null,
      },
    });
    return tx.folder.update({
      where: { id: folder.id },
      data: {
        path: `${parentPath}/${folder.id}`,
      },
    });
  });

  return created;
}

export async function moveFolder(
  ctx: UserSecurityContext,
  folderId: string,
  targetParentId: string | null,
) {
  const { folder } = await authorizeFolder(ctx, folderId, "MOVE");

  if (targetParentId === folderId) {
    throw new Error("A folder cannot be moved into itself.");
  }

  let newParentPath = "";
  let newDepth = 0;

  if (targetParentId) {
    await authorizeFolder(ctx, targetParentId, "CREATE");
    const targetParent = await prisma.folder.findUnique({
      where: { id: targetParentId },
      select: { id: true, path: true, depth: true, isDeleted: true },
    });
    if (!targetParent || targetParent.isDeleted) {
      throw new Error("Target destination folder was not found.");
    }
    // Prevent circular relationship: targetParent cannot be a descendant of folderId
    if (
      targetParent.path === folder.path ||
      targetParent.path.startsWith(`${folder.path}/`)
    ) {
      throw new Error("Cannot move a folder into one of its own subfolders.");
    }
    newParentPath = targetParent.path;
    newDepth = targetParent.depth + 1;
  }

  const oldPath = folder.path;
  const newPath = `${newParentPath}/${folder.id}`;
  const descendants = await prisma.folder.findMany({
    where: { path: { startsWith: `${oldPath}/` } },
    select: { id: true, path: true },
  });

  await prisma.$transaction(async (tx) => {
    await tx.folder.update({
      where: { id: folder.id },
      data: {
        parentId: targetParentId,
        path: newPath,
        depth: newDepth,
      },
    });

    for (const desc of descendants) {
      const updatedPath = `${newPath}${desc.path.slice(oldPath.length)}`;
      const updatedDepth = updatedPath.split("/").filter(Boolean).length - 1;
      await tx.folder.update({
        where: { id: desc.id },
        data: { path: updatedPath, depth: updatedDepth },
      });
    }
  });
}

export async function softDeleteFolderTree(
  ctx: UserSecurityContext,
  folderId: string,
) {
  const { folder } = await authorizeFolder(ctx, folderId, "DELETE");
  const policy = await getStoragePolicy();
  const now = new Date();
  const scheduledPurgeAt = new Date(
    now.getTime() + policy.trashRetentionDays * 24 * 60 * 60 * 1000,
  );

  const subtreeFolders = await prisma.folder.findMany({
    where: {
      OR: [{ id: folder.id }, { path: { startsWith: `${folder.path}/` } }],
      isDeleted: false,
    },
    select: { id: true, parentId: true },
  });

  const folderIds = subtreeFolders.map((f) => f.id);

  await prisma.$transaction(async (tx) => {
    await tx.folder.update({
      where: { id: folder.id },
      data: {
        isDeleted: true,
        deletedAt: now,
        deletedById: ctx.userId,
        scheduledPurgeAt,
        originalParentId: folder.parentId,
      },
    });

    const childIds = folderIds.filter((id) => id !== folder.id);
    if (childIds.length > 0) {
      await tx.folder.updateMany({
        where: { id: { in: childIds } },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedById: ctx.userId,
          scheduledPurgeAt,
        },
      });
    }

    await tx.file.updateMany({
      where: { folderId: { in: folderIds }, isDeleted: false },
      data: {
        isDeleted: true,
        deletedAt: now,
        deletedById: ctx.userId,
        scheduledPurgeAt,
      },
    });
  });

  return { deletedFolders: folderIds.length };
}
