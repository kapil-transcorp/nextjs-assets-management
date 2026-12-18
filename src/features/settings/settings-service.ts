import {
  DEFAULT_ALLOWED_EXTENSIONS,
  DEFAULT_APP_NAME,
  DEFAULT_MAX_UPLOAD_MB,
  DEFAULT_TRASH_RETENTION_DAYS,
} from "@/config/constants";
import type { SettingsSnapshot } from "@/features/settings/settings-client";
import { prisma } from "@/lib/database/prisma";

export async function loadSettingsSnapshot(
  isSuperAdmin: boolean,
): Promise<SettingsSnapshot> {
  const rows = await prisma.systemSetting.findMany({
    where: {
      key: {
        in: isSuperAdmin
          ? ["general.branding", "storage.policy", "security.policy", "email.smtp"]
          : ["general.branding", "storage.policy"],
      },
    },
  });

  const map = new Map(
    rows.map((r) => [r.key, r.value as Record<string, unknown>]),
  );

  const g = map.get("general.branding") ?? {};
  const st = map.get("storage.policy") ?? {};
  const sec = map.get("security.policy") ?? {};
  const em = map.get("email.smtp") ?? {};

  return {
    general: {
      appName: String(g.appName || process.env.APP_NAME || DEFAULT_APP_NAME),
      organizationName: String(g.organizationName || "Enterprise Corp"),
      logoUrl: typeof g.logoUrl === "string" ? g.logoUrl : null,
      faviconUrl: typeof g.faviconUrl === "string" ? g.faviconUrl : null,
      timeZone: String(g.timeZone || "UTC"),
      dateFormat: String(g.dateFormat || "MMM d, yyyy"),
      language: String(g.language || "en-US"),
      maintenanceMode: Boolean(g.maintenanceMode ?? false),
      maintenanceMessage: String(
        g.maintenanceMessage ||
          "Scheduled system maintenance is underway. Standard user access will resume shortly.",
      ),
    },
    storage: {
      activeProvider: st.activeProvider === "s3" ? "s3" : "local",
      maxUploadSizeMb: Number(st.maxUploadSizeMb || DEFAULT_MAX_UPLOAD_MB),
      trashRetentionDays: Number(
        st.trashRetentionDays || DEFAULT_TRASH_RETENTION_DAYS,
      ),
      allowedExtensions: Array.isArray(st.allowedExtensions)
        ? st.allowedExtensions.map(String)
        : [...DEFAULT_ALLOWED_EXTENSIONS],
    },
    ...(isSuperAdmin
      ? {
          security: {
            minPasswordLength: Number(sec.minPasswordLength || 10),
            requireComplexity: Boolean(sec.requireComplexity ?? true),
            sessionDurationSeconds: Number(sec.sessionDurationSeconds || 28800),
            maxLoginAttempts: Number(sec.maxLoginAttempts || 5),
            lockoutMinutes: Number(sec.lockoutMinutes || 15),
            requireTwoFactorForAdmins: Boolean(
              sec.requireTwoFactorForAdmins ?? false,
            ),
            externalSharingEnabled: Boolean(sec.externalSharingEnabled ?? false),
            defaultShareExpiryDays: Number(sec.defaultShareExpiryDays || 7),
          },
          email: {
            host: String(em.host || process.env.SMTP_HOST || ""),
            port: Number(em.port || process.env.SMTP_PORT || 587),
            secure: Boolean(em.secure ?? process.env.SMTP_SECURE === "true"),
            user: String(em.user || process.env.SMTP_USER || ""),
            hasPassword: Boolean(em.passEncrypted || process.env.SMTP_PASS),
            fromName: String(
              em.fromName || process.env.SMTP_FROM_NAME || DEFAULT_APP_NAME,
            ),
            fromEmail: String(
              em.fromEmail || process.env.SMTP_FROM_EMAIL || "noreply@example.com",
            ),
          },
        }
      : {}),
  };
}
