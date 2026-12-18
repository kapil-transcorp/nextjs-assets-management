import { prisma } from "@/lib/database/prisma";
import type { AuthenticatedSession } from "@/lib/auth/session";
import {
  buildAccessibleFolderWhere,
  hasSystemPermission,
} from "@/lib/permissions/evaluator";
import { DEFAULT_APP_NAME } from "@/config/constants";

export interface ShellBranding {
  appName: string;
  organizationName: string;
  logoUrl: string | null;
}

export interface ShellCapabilities {
  canManageUsers: boolean;
  canViewUsers: boolean;
  canManageRoles: boolean;
  canViewAudit: boolean;
  canViewReports: boolean;
  canManageSettings: boolean;
  canManageSecuritySettings: boolean;
}

export interface ShellNotificationSummary {
  id: string;
  type: string;
  title: string;
  message: string;
  resourceUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ShellData {
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    designation: string | null;
    primaryRole: string;
  };
  branding: ShellBranding;
  capabilities: ShellCapabilities;
  storage: {
    usedBytes: number;
    quotaBytes: number;
  };
  unreadNotificationsCount: number;
  recentNotifications: ShellNotificationSummary[];
  pendingAccessRequestsCount?: number;
  topFolders: {
    id: string;
    name: string;
    color: string;
  }[];
}

export async function getShellData(
  auth: AuthenticatedSession,
): Promise<ShellData> {
  const { user, ctx } = auth;

  const capabilities: ShellCapabilities = {
    canViewUsers: hasSystemPermission(ctx, "users.view") || ctx.isAdmin,
    canManageUsers: hasSystemPermission(ctx, "users.manage") || ctx.isAdmin,
    canManageRoles: hasSystemPermission(ctx, "roles.manage"),
    canViewAudit: hasSystemPermission(ctx, "audit.view") || ctx.isAdmin,
    canViewReports: hasSystemPermission(ctx, "reports.view") || ctx.isAdmin,
    canManageSettings: hasSystemPermission(ctx, "settings.manage"),
    canManageSecuritySettings: hasSystemPermission(ctx, "settings.security"),
  };

  const folderWhere = await buildAccessibleFolderWhere(ctx);

  const [
    brandingSetting,
    fileSum,
    versionSum,
    orgQuota,
    unreadCount,
    recentNotifs,
    pendingRequests,
    topFolders,
  ] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: "general.branding" } }),
    prisma.file.aggregate({ _sum: { sizeBytes: true } }),
    prisma.fileVersion.aggregate({ _sum: { sizeBytes: true } }),
    prisma.storageQuota.findFirst({
      where: { targetType: "ORGANIZATION", targetId: null },
    }),
    prisma.notification.count({
      where: { userId: user.id, isRead: false },
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        resourceUrl: true,
        isRead: true,
        createdAt: true,
      },
    }),
    Promise.resolve(0),
    prisma.folder.findMany({
      where: {
        ...folderWhere,
        parentId: null,
        isDeleted: false,
      },
      orderBy: { name: "asc" },
      take: 6,
      select: { id: true, name: true, color: true },
    }),
  ]);

  const rawBranding =
    (brandingSetting?.value as Record<string, unknown> | null) ?? {};

  // Active file size is represented by current file or version sum; avoid double-counting v1
  const totalVersionsBytes = Number(versionSum._sum.sizeBytes ?? 0);
  const totalFilesBytes = Number(fileSum._sum.sizeBytes ?? 0);
  const usedBytes = Math.max(totalVersionsBytes, totalFilesBytes);
  const quotaBytes = Number(
    orgQuota?.limitBytes ?? BigInt(100) * BigInt(1024) * BigInt(1024) * BigInt(1024),
  );

  const primaryRole = ctx.isSuperAdmin
    ? "Super Admin"
    : ctx.isAdmin
      ? "Admin"
      : "User";

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      designation: user.designation,
      primaryRole,
    },
    branding: {
      appName:
        typeof rawBranding.appName === "string" && rawBranding.appName.trim()
          ? rawBranding.appName
          : DEFAULT_APP_NAME,
      organizationName:
        typeof rawBranding.organizationName === "string" &&
        rawBranding.organizationName.trim()
          ? rawBranding.organizationName
          : "Enterprise Corp",
      logoUrl:
        typeof rawBranding.logoUrl === "string" ? rawBranding.logoUrl : null,
    },
    capabilities,
    storage: {
      usedBytes,
      quotaBytes,
    },
    unreadNotificationsCount: unreadCount,
    recentNotifications: recentNotifs.map((n) => ({
      ...n,
      createdAt: n.createdAt.toISOString(),
    })),
    pendingAccessRequestsCount: pendingRequests,
    topFolders,
  };
}
