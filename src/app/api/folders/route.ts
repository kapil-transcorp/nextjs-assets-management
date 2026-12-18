import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import {
  createFolder,
  listAccessibleFolders,
} from "@/lib/services/folder-service";

const createFolderSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required.").max(120),
  description: z.string().max(500).optional().nullable(),
  color: z.string().max(32).optional(),
  parentId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  quotaBytes: z.number().int().positive().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const { ctx } = await requireApiAuth();
    const sp = request.nextUrl.searchParams;
    const parentIdParam = sp.get("parentId");
    const parentId =
      parentIdParam === null
        ? undefined
        : parentIdParam === "" || parentIdParam === "root"
          ? null
          : parentIdParam;
    const search = sp.get("search") || undefined;
    const sortBy = (sp.get("sortBy") || "name") as "name" | "updatedAt" | "size";
    const sortDir = (sp.get("sortDir") || "asc") as "asc" | "desc";
    const tree = sp.get("tree") === "1";

    const folders = await listAccessibleFolders(ctx, {
      parentId,
      search,
      sortBy,
      sortDir,
      tree,
    });

    return jsonOk({ folders });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const input = createFolderSchema.parse(body);

    const folder = await createFolder(ctx, input);

    await recordAuditLog({
      actorId: user.id,
      action: "FOLDER_CREATED",
      resourceType: "FOLDER",
      resourceId: folder.id,
      description: `Created folder "${folder.name}"`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterValue: {
        name: folder.name,
        parentId: folder.parentId,
        departmentId: folder.departmentId,
        color: folder.color,
      },
    });

    return jsonOk(
      {
        folder: {
          ...folder,
          quotaBytes: folder.quotaBytes ? Number(folder.quotaBytes) : null,
        },
      },
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
