import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";
import { sendMail } from "@/lib/email/mailer";
import { loadSettingsSnapshot } from "@/features/settings/settings-service";
import { handleApiError, jsonError, jsonOk } from "@/lib/http/api-response";
import { requireSystemPermission } from "@/lib/permissions/evaluator";
import { encryptString } from "@/lib/security/crypto";
import { invalidateBrandingCache } from "@/lib/services/branding-cache";

const generalSchema = z.object({
  category: z.literal("general"),
  appName: z.string().trim().min(2).max(80),
  organizationName: z.string().trim().min(2).max(120),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  faviconUrl: z.string().trim().max(500).nullable().optional(),
  timeZone: z.string().trim().min(1).max(64),
  dateFormat: z.string().trim().min(2).max(32),
  language: z.string().trim().min(2).max(16),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().trim().max(300).optional(),
});

const storageSchema = z.object({
  category: z.literal("storage"),
  activeProvider: z.enum(["local", "s3"]),
  maxUploadSizeMb: z.number().int().min(1).max(5120),
  trashRetentionDays: z.number().int().min(1).max(365),
  allowedExtensions: z.array(z.string().trim().min(1).max(16)).min(1),
});

const securitySchema = z.object({
  category: z.literal("security"),
  minPasswordLength: z.number().int().min(8).max(64),
  requireComplexity: z.boolean(),
  sessionDurationSeconds: z.number().int().min(300).max(2592000),
  maxLoginAttempts: z.number().int().min(3).max(20),
  lockoutMinutes: z.number().int().min(1).max(1440),
  requireTwoFactorForAdmins: z.boolean(),
  externalSharingEnabled: z.boolean(),
  defaultShareExpiryDays: z.number().int().min(1).max(365),
});

const emailSchema = z.object({
  category: z.literal("email"),
  host: z.string().trim().min(1).max(200),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(200),
  pass: z.string().max(300).optional(),
  fromName: z.string().trim().min(1).max(120),
  fromEmail: z.string().trim().email(),
});

const patchSchema = z.discriminatedUnion("category", [
  generalSchema,
  storageSchema,
  securitySchema,
  emailSchema,
]);


export async function GET() {
  try {
    const { ctx } = await requireApiAuth();
    const snapshot = await loadSettingsSnapshot(ctx.isSuperAdmin);
    return jsonOk(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin) {
      requireSystemPermission(ctx, "settings.manage");
      return jsonError("Only Super Admins can modify organization settings.", 403);
    }

    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const parsed = patchSchema.parse(body);

    if (parsed.category === "general") {
      const { category: _c, ...value } = parsed;
      void _c;
      await prisma.systemSetting.upsert({
        where: { key: "general.branding" },
        update: { value, updatedById: user.id },
        create: {
          key: "general.branding",
          category: "general",
          value,
          updatedById: user.id,
        },
      });
      invalidateBrandingCache();
    } else if (parsed.category === "storage") {
      const normalized = {
        activeProvider: parsed.activeProvider,
        maxUploadSizeMb: parsed.maxUploadSizeMb,
        trashRetentionDays: parsed.trashRetentionDays,
        allowedExtensions: Array.from(
          new Set(
            parsed.allowedExtensions
              .map((ext) => ext.replace(/^\./, "").toLowerCase())
              .filter(Boolean),
          ),
        ),
      };
      await prisma.systemSetting.upsert({
        where: { key: "storage.policy" },
        update: { value: normalized, updatedById: user.id },
        create: {
          key: "storage.policy",
          category: "storage",
          value: normalized,
          updatedById: user.id,
        },
      });
      await prisma.storageProvider.updateMany({
        data: { isDefault: false },
      });
      await prisma.storageProvider.updateMany({
        where: { type: parsed.activeProvider === "s3" ? "S3" : "LOCAL" },
        data: { isDefault: true },
      });
    } else if (parsed.category === "security") {
      const { category: _c, ...value } = parsed;
      void _c;
      await prisma.systemSetting.upsert({
        where: { key: "security.policy" },
        update: { value, updatedById: user.id },
        create: {
          key: "security.policy",
          category: "security",
          value,
          updatedById: user.id,
        },
      });
    } else if (parsed.category === "email") {
      const existing = await prisma.systemSetting.findUnique({
        where: { key: "email.smtp" },
      });
      const existingVal =
        existing?.value && typeof existing.value === "object"
          ? (existing.value as Record<string, unknown>)
          : {};
      const passEncrypted =
        parsed.pass && parsed.pass.trim().length > 0
          ? encryptString(parsed.pass)
          : typeof existingVal.passEncrypted === "string"
            ? existingVal.passEncrypted
            : undefined;

      const value = {
        host: parsed.host,
        port: parsed.port,
        secure: parsed.secure,
        user: parsed.user,
        ...(passEncrypted ? { passEncrypted } : {}),
        fromName: parsed.fromName,
        fromEmail: parsed.fromEmail,
      };

      await prisma.systemSetting.upsert({
        where: { key: "email.smtp" },
        update: { value, isEncrypted: Boolean(passEncrypted), updatedById: user.id },
        create: {
          key: "email.smtp",
          category: "email",
          value,
          isEncrypted: Boolean(passEncrypted),
          updatedById: user.id,
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      action: "SETTINGS_UPDATED",
      resourceType: "SETTINGS",
      description: `Updated ${parsed.category} settings`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterValue: { category: parsed.category },
    });

    const snapshot = await loadSettingsSnapshot(true);
    return jsonOk(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin) {
      return jsonError("Only Super Admins can send test emails.", 403);
    }

    const meta = extractRequestMeta(request.headers);
    const body = await request.json();
    const { toEmail } = z.object({ toEmail: z.string().trim().email() }).parse(body);

    const result = await sendMail({
      to: toEmail,
      subject: "Asset Management — SMTP Test Message",
      html: `<p>Your SMTP configuration for <strong>Asset Management</strong> is working correctly.</p><p>Triggered by ${user.email}.</p>`,
      text: `Your SMTP configuration for Asset Management is working correctly. Triggered by ${user.email}.`,
    });

    await recordAuditLog({
      actorId: user.id,
      action: "SETTINGS_TEST_EMAIL",
      resourceType: "SETTINGS",
      status: result.delivered ? "SUCCESS" : "FAILURE",
      description: `Test email to ${toEmail}: ${result.delivered ? "delivered" : result.reason}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    if (!result.delivered) {
      return jsonError(result.reason || "SMTP delivery failed.", 400);
    }

    return jsonOk({
      message: `Test email sent to ${toEmail} (Message ID: ${result.messageId ?? "ok"}).`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
