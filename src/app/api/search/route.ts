import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import {
  buildAccessibleFileWhere,
  buildAccessibleFolderWhere,
} from "@/lib/permissions/evaluator";

export async function GET(request: NextRequest) {
  try {
    const { ctx } = await requireApiAuth();
    const q = (request.nextUrl.searchParams.get("q") || "").trim();
    const type = request.nextUrl.searchParams.get("type") || "all";
    const extension = (request.nextUrl.searchParams.get("extension") || "")
      .trim()
      .toLowerCase();
    const departmentId = request.nextUrl.searchParams.get("departmentId") || "";
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const limit = Math.min(
      50,
      Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 12)),
    );

    const [folderPermWhere, filePermWhere] = await Promise.all([
      buildAccessibleFolderWhere(ctx),
      buildAccessibleFileWhere(ctx),
    ]);

    const folderQueryFilter = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { description: { contains: q, mode: "insensitive" as const } },
            { department: { name: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {};

    const fileQueryFilter = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { extension: { contains: q, mode: "insensitive" as const } },
            { description: { contains: q, mode: "insensitive" as const } },
            { department: { name: { contains: q, mode: "insensitive" as const } } },
            { owner: { name: { contains: q, mode: "insensitive" as const } } },
            {
              tags: {
                some: {
                  tag: { name: { contains: q, mode: "insensitive" as const } },
                },
              },
            },
          ],
        }
      : {};

    const [folders, files, totalFiles] = await Promise.all([
      type === "files"
        ? Promise.resolve([])
        : prisma.folder.findMany({
            where: {
              ...folderPermWhere,
              ...folderQueryFilter,
              isDeleted: false,
              ...(departmentId ? { departmentId } : {}),
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
            select: {
              id: true,
              name: true,
              color: true,
              description: true,
              updatedAt: true,
              department: { select: { id: true, name: true } },
              _count: { select: { files: { where: { isDeleted: false } } } },
            },
          }),
      type === "folders"
        ? Promise.resolve([])
        : prisma.file.findMany({
            where: {
              ...filePermWhere,
              ...fileQueryFilter,
              isDeleted: false,
              ...(extension ? { extension } : {}),
              ...(departmentId ? { departmentId } : {}),
            },
            orderBy: { updatedAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
            select: {
              id: true,
              name: true,
              extension: true,
              mimeType: true,
              sizeBytes: true,
              updatedAt: true,
              folder: { select: { id: true, name: true } },
              department: { select: { id: true, name: true } },
              owner: { select: { id: true, name: true } },
            },
          }),
      type === "folders"
        ? Promise.resolve(0)
        : prisma.file.count({
            where: {
              ...filePermWhere,
              ...fileQueryFilter,
              isDeleted: false,
              ...(extension ? { extension } : {}),
              ...(departmentId ? { departmentId } : {}),
            },
          }),
    ]);

    return jsonOk({
      query: q,
      folders: folders.map((f) => ({
        id: f.id,
        name: f.name,
        color: f.color,
        description: f.description,
        departmentName: f.department?.name ?? null,
        fileCount: f._count.files,
        updatedAt: f.updatedAt.toISOString(),
      })),
      files: files.map((f) => ({
        id: f.id,
        name: f.name,
        extension: f.extension,
        mimeType: f.mimeType,
        sizeBytes: Number(f.sizeBytes),
        folderId: f.folder?.id ?? null,
        folderName: f.folder?.name ?? "Root",
        departmentName: f.department?.name ?? null,
        ownerName: f.owner.name,
        updatedAt: f.updatedAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        totalFiles,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
