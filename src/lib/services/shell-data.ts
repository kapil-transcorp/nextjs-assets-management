import type { AuthenticatedSession } from "@/lib/auth/session";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { getCachedBrandingState } from "@/lib/services/branding-cache";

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

  const branding = await getCachedBrandingState();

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
      appName: branding.appName,
      organizationName: branding.organizationName,
      logoUrl: branding.logoUrl,
    },
    capabilities,
    storage: {
      usedBytes: 0,
      quotaBytes: 0,
    },
    unreadNotificationsCount: 0,
    recentNotifications: [],
    pendingAccessRequestsCount: 0,
    topFolders: [],
  };
}
