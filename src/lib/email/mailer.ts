import nodemailer from "nodemailer";
import { prisma } from "@/lib/database/prisma";
import { decryptString } from "@/lib/security/crypto";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
}

export async function getSmtpConfig(): Promise<SmtpConfig | null> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "email.smtp" },
    });
    if (setting?.value && typeof setting.value === "object") {
      const val = setting.value as Record<string, unknown>;
      const host = String(val.host || process.env.SMTP_HOST || "").trim();
      if (!host) return null;
      const encryptedPass = typeof val.passEncrypted === "string" ? val.passEncrypted : "";
      let pass = process.env.SMTP_PASS || "";
      if (encryptedPass) {
        try {
          pass = decryptString(encryptedPass);
        } catch {
          pass = process.env.SMTP_PASS || "";
        }
      }
      return {
        host,
        port: Number(val.port || process.env.SMTP_PORT || 587),
        secure: Boolean(val.secure ?? process.env.SMTP_SECURE === "true"),
        user: String(val.user || process.env.SMTP_USER || ""),
        pass,
        fromName: String(
          val.fromName || process.env.SMTP_FROM_NAME || "Asset Management",
        ),
        fromEmail: String(
          val.fromEmail || process.env.SMTP_FROM_EMAIL || "noreply@example.com",
        ),
      };
    }
  } catch {
    // Fallback to environment variables
  }

  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;
  return {
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    fromName: process.env.SMTP_FROM_NAME || "Asset Management",
    fromEmail: process.env.SMTP_FROM_EMAIL || "noreply@example.com",
  };
}

export async function sendMail(options: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<{ delivered: boolean; messageId?: string; reason?: string }> {
  const cfg = await getSmtpConfig();
  if (!cfg) {
    return {
      delivered: false,
      reason: "SMTP is not configured. Message logged locally.",
    };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
  });

  const info = await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  });

  return { delivered: true, messageId: info.messageId };
}
