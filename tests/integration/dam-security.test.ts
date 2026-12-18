import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/database/prisma";
import {
  AuthorizationError,
  assertNotLastSuperAdmin,
  authorizeFile,
  authorizeFolder,
  buildAccessibleFileWhere,
  buildAccessibleFolderWhere,
  getUserSecurityContext,
} from "@/lib/permissions/evaluator";
import { moveFolder, softDeleteFolderTree } from "@/lib/services/folder-service";
import { assertQuotaAvailable } from "@/lib/storage/file-security";

describe("Enterprise RBAC, Permissions & DAM Security Integration", () => {
  let superAdminId = "";
  let regularUserId = "";
  let adminUserId = "";
  let financeDeptId = "";
  let marketingDeptId = "";

  const createdFolderIds: string[] = [];
  const createdFileIds: string[] = [];

  beforeAll(async () => {
    const [superAdmin, admin, user, financeDept, marketingDept] =
      await Promise.all([
        prisma.user.findFirstOrThrow({
          where: {
            userRoles: { some: { role: { slug: "super-admin" } } },
            isActive: true,
          },
        }),
        prisma.user.findFirstOrThrow({
          where: {
            userRoles: { some: { role: { slug: "admin" } } },
            isActive: true,
          },
        }),
        prisma.user.findFirstOrThrow({
          where: {
            userRoles: { some: { role: { slug: "user" } } },
            isActive: true,
          },
        }),
        prisma.department.findFirstOrThrow({ where: { slug: "finance" } }),
        prisma.department.findFirstOrThrow({ where: { slug: "marketing" } }),
      ]);

    superAdminId = superAdmin.id;
    adminUserId = admin.id;
    regularUserId = user.id;
    financeDeptId = financeDept.id;
    marketingDeptId = marketingDept.id;
  });

  afterAll(async () => {
    if (createdFileIds.length > 0) {
      await prisma.file.deleteMany({ where: { id: { in: createdFileIds } } });
    }
    if (createdFolderIds.length > 0) {
      await prisma.folder.deleteMany({
        where: { id: { in: [...createdFolderIds].reverse() } },
      });
    }
    await prisma.$disconnect();
  });

  it("shows all workspace folders and documents to all authenticated users and admins", async () => {
    const sharedFolder = await prisma.folder.create({
      data: {
        name: `Test Workspace Folder ${Date.now()}`,
        departmentId: financeDeptId,
        ownerId: adminUserId,
        depth: 0,
      },
    });
    await prisma.folder.update({
      where: { id: sharedFolder.id },
      data: { path: `/${sharedFolder.id}` },
    });
    createdFolderIds.push(sharedFolder.id);

    const sharedFile = await prisma.file.create({
      data: {
        name: `Test Shared Workspace File ${Date.now()}.txt`,
        extension: "txt",
        mimeType: "text/plain",
        sizeBytes: BigInt(128),
        checksumSha256: "test-checksum-sha256",
        storageKey: `test/${Date.now()}.txt`,
        folderId: sharedFolder.id,
        departmentId: financeDeptId,
        ownerId: adminUserId,
      },
    });
    createdFileIds.push(sharedFile.id);

    const [userCtx, adminCtx, superCtx] = await Promise.all([
      getUserSecurityContext(regularUserId),
      getUserSecurityContext(adminUserId),
      getUserSecurityContext(superAdminId),
    ]);
    expect(userCtx).not.toBeNull();
    expect(adminCtx).not.toBeNull();
    expect(superCtx).not.toBeNull();

    // All roles can VIEW, PREVIEW, DOWNLOAD every document and folder
    const userFolderAccess = await authorizeFolder(userCtx!, sharedFolder.id, "VIEW");
    expect(userFolderAccess.folder.id).toBe(sharedFolder.id);

    const userFileAccess = await authorizeFile(userCtx!, sharedFile.id, "DOWNLOAD");
    expect(userFileAccess.file.id).toBe(sharedFile.id);

    const visibleFolders = await prisma.folder.findMany({
      where: {
        AND: [await buildAccessibleFolderWhere(userCtx!), { id: sharedFolder.id }],
      },
    });
    expect(visibleFolders).toHaveLength(1);

    const visibleFiles = await prisma.file.findMany({
      where: {
        AND: [await buildAccessibleFileWhere(userCtx!), { id: sharedFile.id }],
      },
    });
    expect(visibleFiles).toHaveLength(1);

    // Admins also have unrestricted view & management access across folders
    const adminAccess = await authorizeFolder(adminCtx!, sharedFolder.id, "DELETE");
    expect(adminAccess.folder.id).toBe(sharedFolder.id);
    const superAccess = await authorizeFile(superCtx!, sharedFile.id, "DELETE");
    expect(superAccess.file.id).toBe(sharedFile.id);
  });

  it("blocks regular users from deleting or modifying another owner's file while permitting their own", async () => {
    const adminFile = await prisma.file.create({
      data: {
        name: `Admin Owned ${Date.now()}.txt`,
        extension: "txt",
        mimeType: "text/plain",
        sizeBytes: BigInt(128),
        checksumSha256: "test-checksum-sha256",
        storageKey: `test/admin-${Date.now()}.txt`,
        ownerId: adminUserId,
      },
    });
    createdFileIds.push(adminFile.id);

    const userOwnedFile = await prisma.file.create({
      data: {
        name: `User Owned ${Date.now()}.txt`,
        extension: "txt",
        mimeType: "text/plain",
        sizeBytes: BigInt(128),
        checksumSha256: "test-checksum-sha256",
        storageKey: `test/user-${Date.now()}.txt`,
        ownerId: regularUserId,
      },
    });
    createdFileIds.push(userOwnedFile.id);

    const userCtx = await getUserSecurityContext(regularUserId);
    const adminCtx = await getUserSecurityContext(adminUserId);

    // Regular user can view & download admin's file, but cannot delete it
    await expect(authorizeFile(userCtx!, adminFile.id, "VIEW")).resolves.toBeTruthy();
    await expect(authorizeFile(userCtx!, adminFile.id, "DELETE")).rejects.toThrow(
      AuthorizationError,
    );

    // Regular user can delete their own file; Admin can manage any file
    await expect(authorizeFile(userCtx!, userOwnedFile.id, "DELETE")).resolves.toBeTruthy();
    await expect(authorizeFile(adminCtx!, userOwnedFile.id, "DELETE")).resolves.toBeTruthy();
  });

  it("prevents moving a folder into itself or its descendants", async () => {
    const root = await prisma.folder.create({
      data: {
        name: `Test Root ${Date.now()}`,
        departmentId: marketingDeptId,
        ownerId: superAdminId,
        depth: 0,
      },
    });
    await prisma.folder.update({
      where: { id: root.id },
      data: { path: `/${root.id}` },
    });
    createdFolderIds.push(root.id);

    const nested = await prisma.folder.create({
      data: {
        name: `Test Nested ${Date.now()}`,
        parentId: root.id,
        departmentId: marketingDeptId,
        ownerId: superAdminId,
        depth: 1,
        path: `/${root.id}/pending`,
      },
    });
    await prisma.folder.update({
      where: { id: nested.id },
      data: { path: `/${root.id}/${nested.id}` },
    });
    createdFolderIds.push(nested.id);

    const superCtx = await getUserSecurityContext(superAdminId);
    await expect(
      moveFolder(superCtx!, root.id, nested.id),
    ).rejects.toThrow(/subfolder/i);

    await softDeleteFolderTree(superCtx!, root.id);
    const reloaded = await prisma.folder.findUniqueOrThrow({
      where: { id: nested.id },
    });
    expect(reloaded.isDeleted).toBe(true);
  });

  it("prevents removing or demoting the last active Super Admin", async () => {
    await expect(assertNotLastSuperAdmin(superAdminId)).rejects.toThrow(
      AuthorizationError,
    );
  });

  it("rejects uploads exceeding configured storage quota", async () => {
    await expect(
      assertQuotaAvailable({
        userId: regularUserId,
        departmentId: financeDeptId,
        incomingBytes: 1024 * 1024 * 1024 * 1024 * 50, // 50 TB
      }),
    ).rejects.toThrow(/quota/i);
  });
});
