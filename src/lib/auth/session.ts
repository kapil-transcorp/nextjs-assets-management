import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/auth";
import {
  getUserSecurityContextWithProfile,
  type UserSecurityContext,
} from "@/lib/permissions/evaluator";
import { getCachedBrandingState } from "@/lib/services/branding-cache";

export class MaintenanceModeError extends Error {
  status = 503;
  constructor(
    message = "System is currently in scheduled maintenance mode. Please try again later.",
  ) {
    super(message);
    this.name = "MaintenanceModeError";
  }
}

async function getMaintenanceState(): Promise<{
  enabled: boolean;
  message?: string;
}> {
  const branding = await getCachedBrandingState();
  return {
    enabled: branding.maintenanceMode,
    message: branding.maintenanceMessage,
  };
}

export interface AuthenticatedSession {
  user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    employeeId: string | null;
    designation: string | null;
    twoFactorEnabled: boolean;
    sessionVersion: number;
  };
  ctx: UserSecurityContext;
}

export const getSessionAuth = cache(async (): Promise<{
  status: "authenticated" | "unauthenticated" | "expired";
  data: AuthenticatedSession | null;
}> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { status: "unauthenticated", data: null };
  }

  if (
    session.user.sessionExpiresAt &&
    Date.now() > session.user.sessionExpiresAt
  ) {
    return { status: "expired", data: null };
  }

  const resolved = await getUserSecurityContextWithProfile(session.user.id);
  if (
    !resolved ||
    !resolved.profile.isActive ||
    resolved.profile.deletedAt ||
    resolved.profile.sessionVersion !== session.user.sessionVersion
  ) {
    return { status: "expired", data: null };
  }

  const { profile, ctx } = resolved;

  return {
    status: "authenticated",
    data: {
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        employeeId: profile.employeeId,
        designation: profile.designation,
        twoFactorEnabled: profile.twoFactorEnabled,
        sessionVersion: profile.sessionVersion,
      },
      ctx,
    },
  };
});

export class UnauthenticatedError extends Error {
  status = 401;
  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

export async function requirePageAuth(): Promise<AuthenticatedSession> {
  const res = await getSessionAuth();
  if (res.status === "expired") {
    redirect("/session-expired");
  }
  if (res.status === "unauthenticated" || !res.data) {
    redirect("/login");
  }
  if (!res.data.ctx.isSuperAdmin && !res.data.ctx.isAdmin) {
    const maintenance = await getMaintenanceState();
    if (maintenance.enabled) {
      redirect("/maintenance");
    }
  }
  return res.data;
}

export async function requireApiAuth(): Promise<AuthenticatedSession> {
  const res = await getSessionAuth();
  if (res.status !== "authenticated" || !res.data) {
    throw new UnauthenticatedError(
      res.status === "expired"
        ? "Your session has expired. Please sign in again."
        : "Authentication required.",
    );
  }
  if (!res.data.ctx.isSuperAdmin && !res.data.ctx.isAdmin) {
    const maintenance = await getMaintenanceState();
    if (maintenance.enabled) {
      throw new MaintenanceModeError(maintenance.message);
    }
  }
  return res.data;
}
