import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { authorizeFile, authorizeFolder } from "@/lib/permissions/evaluator";

const toggleSchema = z.object({
  resourceType: z.enum(["FILE", "FOLDER"]),
  fileId: z.string().uuid().optional(),
  folderId: z.string().uuid().optional(),
});

export async function GET() {
  try {
    const { user } = await requireApiAuth();
    const favorites = await prisma.favorite.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        folder: {
          select: {
            id: true,
            name: true,
            color: true,
            isDeleted: true,
            updatedAt: true,
            _count: { select: { files: { where: { isDeleted: false } } } },
          },
        },
        file: {
          select: {
            id: true,
            name: true,
            extension: true,
            mimeType: true,
            sizeBytes: true,
            isDeleted: true,
            updatedAt: true,
            folder: { select: { name: true } },
          },
        },
      },
    });

    return jsonOk({
      folders: favorites
        .filter((f) => f.folder && !f.folder.isDeleted)
        .map((f) => ({
          id: f.folder!.id,
          name: f.folder!.name,
          color: f.folder!.color,
          fileCount: f.folder!._count.files,
          updatedAt: f.folder!.updatedAt.toISOString(),
        })),
      files: favorites
        .filter((f) => f.file && !f.file.isDeleted)
        .map((f) => ({
          id: f.file!.id,
          name: f.file!.name,
          extension: f.file!.extension,
          mimeType: f.file!.mimeType,
          sizeBytes: Number(f.file!.sizeBytes),
          folderName: f.file!.folder?.name ?? "Root",
          updatedAt: f.file!.updatedAt.toISOString(),
        })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const body = await request.json();
    const { resourceType, fileId, folderId } = toggleSchema.parse(body);

    if (resourceType === "FOLDER") {
      if (!folderId) return jsonError("folderId is required.", 400);
      await authorizeFolder(ctx, folderId, "VIEW");
      const existing = await prisma.favorite.findUnique({
        where: { userId_folderId: { userId: user.id, folderId } },
      });
      if (existing) {
        await prisma.favorite.delete({ where: { id: existing.id } });
        return jsonOk({ favorited: false });
      }
      await prisma.favorite.create({
        data: { userId: user.id, resourceType: "FOLDER", folderId },
      });
      return jsonOk({ favorited: true });
    }

    if (!fileId) return jsonError("fileId is required.", 400);
    await authorizeFile(ctx, fileId, "VIEW");
    const existing = await prisma.favorite.findUnique({
      where: { userId_fileId: { userId: user.id, fileId } },
    });
    if (existing) {
      await prisma.favorite.delete({ where: { id: existing.id } });
      return jsonOk({ favorited: false });
    }
    await prisma.favorite.create({
      data: { userId: user.id, resourceType: "FILE", fileId },
    });
    return jsonOk({ favorited: true });
  } catch (error) {
    return handleApiError(error);
  }
}
