import { prisma } from "@/lib/database/prisma";
import type { AuditStatus, Prisma, ResourceType } from "@/generated/prisma/client";

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "token",
  "tokenhash",
  "secret",
  "twofactorsecretencrypted",
  "smtppass",
  "s3secretaccesskey",
  "access_token",
  "refresh_token",
  "id_token",
]);

function sanitizeAuditPayload(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditPayload(item) ?? null) as Prisma.InputJsonArray;
  }
  if (typeof value === "object") {
    const out: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeAuditPayload(v) ?? null;
      }
    }
    return out;
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  return String(value);
}

export interface AuditLogInput {
  actorId?: string | null;
  action: string;
  resourceType: ResourceType;
  resourceId?: string | null;
  description: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  status?: AuditStatus;
  beforeValue?: unknown;
  afterValue?: unknown;
  metadata?: unknown;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        description: input.description,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        status: input.status ?? "SUCCESS",
        beforeValue: sanitizeAuditPayload(input.beforeValue),
        afterValue: sanitizeAuditPayload(input.afterValue),
        metadata: sanitizeAuditPayload(input.metadata),
      },
    });
  } catch (err) {
    // Audit log persistence errors should never crash primary auth/asset flows,
    // but must be logged to server diagnostics.
    console.error("[audit] Failed to record audit log:", err);
  }
}

export function extractRequestMeta(headers: Headers): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const forwarded = headers.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    null;
  const userAgent = headers.get("user-agent") || null;
  return { ipAddress, userAgent };
}
