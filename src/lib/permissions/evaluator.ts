import { prisma } from "@/lib/database/prisma";
import { SYSTEM_ROLE_SLUGS } from "@/config/constants";
import type {
  PermissionAction,
  Prisma,
} from "@/generated/prisma/client";

export class AuthorizationError extends Error {
  status = 403;
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

export class NotFoundError extends Error {
  status = 404;
  constructor(message = "Resource not found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

export interface UserSecurityContext {
  userId: string;
  email: string;
  name: string;
  isActive: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  maxRolePriority: number;
  roleIds: string[];
  roleSlugs: string[];
  systemPermissions: Set<string>;
  departmentIds: string[];
  managedDepartmentIds: string[];
  groupIds: string[];
}

const ALL_RESOURCE_ACTIONS: PermissionAction[] = [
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
];

const WORKSPACE_FOLDER_MEMBER_ACTIONS: PermissionAction[] = [
  "VIEW",
  "PREVIEW",
  "UPLOAD",
  "DOWNLOAD",
  "CREATE",
  "COPY",
];

const WORKSPACE_FILE_MEMBER_ACTIONS: PermissionAction[] = [
  "VIEW",
  "PREVIEW",
  "DOWNLOAD",
  "COPY",
];

export interface UserAuthProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  employeeId: string | null;
  designation: string | null;
  isActive: boolean;
  deletedAt: Date | null;
  twoFactorEnabled: boolean;
  sessionVersion: number;
}

export async function getUserSecurityContextWithProfile(
  userId: string,
): Promise<{ profile: UserAuthProfile; ctx: UserSecurityContext } | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      employeeId: true,
      designation: true,
      isActive: true,
      deletedAt: true,
      twoFactorEnabled: true,
      sessionVersion: true,
      userRoles: {
        select: {
          role: {
            select: {
              id: true,
              slug: true,
              priority: true,
              rolePermissions: {
                select: {
                  permission: {
                    select: { key: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!user || !user.isActive || user.deletedAt) {
    return null;
  }

  const roleIds: string[] = [];
  const roleSlugs: string[] = [];
  const systemPermissions = new Set<string>();
  let maxRolePriority = 0;

  for (const ur of user.userRoles) {
    roleIds.push(ur.role.id);
    roleSlugs.push(ur.role.slug);
    if (ur.role.priority > maxRolePriority) {
      maxRolePriority = ur.role.priority;
    }
    for (const rp of ur.role.rolePermissions) {
      systemPermissions.add(rp.permission.key);
    }
  }

  const isSuperAdmin = roleSlugs.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN);
  const isAdmin = isSuperAdmin || roleSlugs.includes(SYSTEM_ROLE_SLUGS.ADMIN);

  return {
    profile: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      employeeId: user.employeeId,
      designation: user.designation,
      isActive: user.isActive,
      deletedAt: user.deletedAt,
      twoFactorEnabled: user.twoFactorEnabled,
      sessionVersion: user.sessionVersion,
    },
    ctx: {
      userId: user.id,
      email: user.email,
      name: user.name,
      isActive: user.isActive,
      isSuperAdmin,
      isAdmin,
      maxRolePriority,
      roleIds,
      roleSlugs,
      systemPermissions,
      departmentIds: [],
      managedDepartmentIds: [],
      groupIds: [],
    },
  };
}

export async function getUserSecurityContext(
  userId: string,
): Promise<UserSecurityContext | null> {
  const res = await getUserSecurityContextWithProfile(userId);
  return res?.ctx ?? null;
}

export function getAllowedFolderActions(
  ctx: UserSecurityContext,
  ownerId: string,
): PermissionAction[] {
  if (ctx.isSuperAdmin || ctx.isAdmin || ownerId === ctx.userId) {
    return ALL_RESOURCE_ACTIONS;
  }
  return WORKSPACE_FOLDER_MEMBER_ACTIONS;
}

export function getAllowedFileActions(
  ctx: UserSecurityContext,
  ownerId: string,
): PermissionAction[] {
  if (ctx.isSuperAdmin || ctx.isAdmin || ownerId === ctx.userId) {
    return ALL_RESOURCE_ACTIONS;
  }
  return WORKSPACE_FILE_MEMBER_ACTIONS;
}

export function hasSystemPermission(
  ctx: UserSecurityContext,
  permissionKey: string,
): boolean {
  if (!ctx.isActive) return false;
  if (ctx.isSuperAdmin) return true;
  return ctx.systemPermissions.has(permissionKey);
}

export function requireSystemPermission(
  ctx: UserSecurityContext,
  permissionKey: string,
): void {
  if (!hasSystemPermission(ctx, permissionKey)) {
    throw new AuthorizationError(
      `Missing required system permission: ${permissionKey}`,
    );
  }
}

export async function canManageTargetUser(
  actor: UserSecurityContext,
  targetUserId: string,
): Promise<{ allowed: boolean; reason?: string }> {
  if (actor.isSuperAdmin) return { allowed: true };
  if (!hasSystemPermission(actor, "users.manage")) {
    return { allowed: false, reason: "Insufficient user management permissions." };
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      userRoles: { select: { role: { select: { slug: true, priority: true } } } },
      departmentMemberships: { select: { departmentId: true } },
    },
  });

  if (!target) {
    return { allowed: false, reason: "Target user does not exist." };
  }

  const targetIsSuperAdmin = target.userRoles.some(
    (ur) => ur.role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN,
  );
  if (targetIsSuperAdmin) {
    return { allowed: false, reason: "Admins cannot modify Super Admin accounts." };
  }

  const targetMaxPriority = Math.max(
    0,
    ...target.userRoles.map((ur) => ur.role.priority),
  );
  if (targetMaxPriority >= actor.maxRolePriority && actor.userId !== target.id) {
    return {
      allowed: false,
      reason: "Cannot manage a user with equal or higher role priority.",
    };
  }

  return { allowed: true };
}

export async function assertNotLastSuperAdmin(
  targetUserId: string,
): Promise<void> {
  const superAdminRole = await prisma.role.findUnique({
    where: { slug: SYSTEM_ROLE_SLUGS.SUPER_ADMIN },
    select: { id: true },
  });
  if (!superAdminRole) return;

  const targetHasSuperAdmin = await prisma.userRole.findFirst({
    where: { userId: targetUserId, roleId: superAdminRole.id },
  });
  if (!targetHasSuperAdmin) return;

  const otherActiveSuperAdmins = await prisma.userRole.count({
    where: {
      roleId: superAdminRole.id,
      userId: { not: targetUserId },
      user: { isActive: true, deletedAt: null },
    },
  });

  if (otherActiveSuperAdmins === 0) {
    throw new AuthorizationError(
      "Cannot deactivate, delete, or demote the last active Super Admin.",
    );
  }
}

export async function evaluateFolderPermissions(
  ctx: UserSecurityContext,
  folderId: string,
  options: { includeDeleted?: boolean } = {},
): Promise<{
  folder: {
    id: string;
    name: string;
    parentId: string | null;
    path: string;
    departmentId: string | null;
    ownerId: string;
    isDeleted: boolean;
  };
  allowedActions: Set<PermissionAction>;
}> {
  const folder = await prisma.folder.findUnique({
    where: { id: folderId },
    select: {
      id: true,
      name: true,
      parentId: true,
      path: true,
      departmentId: true,
      ownerId: true,
      isDeleted: true,
    },
  });

  if (!folder || (!options.includeDeleted && folder.isDeleted)) {
    throw new NotFoundError("Folder not found.");
  }

  if (ctx.isSuperAdmin || ctx.isAdmin || folder.ownerId === ctx.userId) {
    return { folder, allowedActions: new Set(ALL_RESOURCE_ACTIONS) };
  }

  return { folder, allowedActions: new Set(WORKSPACE_FOLDER_MEMBER_ACTIONS) };
}

export async function authorizeFolder(
  ctx: UserSecurityContext,
  folderId: string,
  action: PermissionAction,
  options: { includeDeleted?: boolean } = {},
) {
  const { folder, allowedActions } = await evaluateFolderPermissions(
    ctx,
    folderId,
    options,
  );
  if (!allowedActions.has(action)) {
    throw new AuthorizationError(
      `Permission denied: ${action} on folder "${folder.name}".`,
    );
  }
  return { folder, allowedActions };
}

export async function evaluateFilePermissions(
  ctx: UserSecurityContext,
  fileId: string,
  options: { includeDeleted?: boolean } = {},
): Promise<{
  file: {
    id: string;
    name: string;
    folderId: string | null;
    departmentId: string | null;
    ownerId: string;
    isDeleted: boolean;
    quarantineStatus: string;
  };
  allowedActions: Set<PermissionAction>;
}> {
  const file = await prisma.file.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      name: true,
      folderId: true,
      departmentId: true,
      ownerId: true,
      isDeleted: true,
      quarantineStatus: true,
      folder: {
        select: {
          id: true,
          path: true,
        },
      },
    },
  });

  if (!file || (!options.includeDeleted && file.isDeleted)) {
    throw new NotFoundError("File not found.");
  }

  if (ctx.isSuperAdmin || ctx.isAdmin || file.ownerId === ctx.userId) {
    return { file, allowedActions: new Set(ALL_RESOURCE_ACTIONS) };
  }

  return { file, allowedActions: new Set(WORKSPACE_FILE_MEMBER_ACTIONS) };
}

export async function authorizeFile(
  ctx: UserSecurityContext,
  fileId: string,
  action: PermissionAction,
  options: { includeDeleted?: boolean } = {},
) {
  const { file, allowedActions } = await evaluateFilePermissions(
    ctx,
    fileId,
    options,
  );
  if (!allowedActions.has(action)) {
    throw new AuthorizationError(
      `Permission denied: ${action} on file "${file.name}".`,
    );
  }
  return { file, allowedActions };
}

/**
 * All active non-deleted folders and files are visible to all authenticated
 * users and admins across the workspace (per-user document assignment is disabled).
 */
export async function getAccessibleFolderIds(
  _ctx: UserSecurityContext,
): Promise<string[] | null> {
  void _ctx;
  return null;
}

export async function buildAccessibleFolderWhere(
  _ctx: UserSecurityContext,
): Promise<Prisma.FolderWhereInput> {
  void _ctx;
  return {};
}

export async function buildAccessibleFileWhere(
  _ctx: UserSecurityContext,
): Promise<Prisma.FileWhereInput> {
  void _ctx;
  return {};
}
