import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/database/prisma";
import {
  getUserSecurityContext,
  type UserSecurityContext,
} from "@/lib/permissions/evaluator";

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
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "general.branding" },
      select: { value: true },
    });
    if (setting?.value && typeof setting.value === "object") {
      const val = setting.value as Record<string, unknown>;
      return {
        enabled: Boolean(val.maintenanceMode),
        message:
          typeof val.maintenanceMessage === "string" &&
          val.maintenanceMessage.trim()
            ? val.maintenanceMessage.trim()
            : undefined,
      };
    }
  } catch {
    // Allow boot/test fallback
  }
  return { enabled: false };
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

export async function getSessionAuth(): Promise<{
  status: "authenticated" | "unauthenticated" | "expired";
  data: AuthenticatedSession | null;
}> {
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

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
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
    },
  });

  if (
    !dbUser ||
    !dbUser.isActive ||
    dbUser.deletedAt ||
    dbUser.sessionVersion !== session.user.sessionVersion
  ) {
    return { status: "expired", data: null };
  }

  const ctx = await getUserSecurityContext(dbUser.id);
  if (!ctx) {
    return { status: "expired", data: null };
  }

  return {
    status: "authenticated",
    data: {
      user: {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        avatarUrl: dbUser.avatarUrl,
        employeeId: dbUser.employeeId,
        designation: dbUser.designation,
        twoFactorEnabled: dbUser.twoFactorEnabled,
        sessionVersion: dbUser.sessionVersion,
      },
      ctx,
    },
  };
}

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
