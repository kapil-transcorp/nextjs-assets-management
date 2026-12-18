import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  APP_NAME: z.string().default("Asset Management"),
  AUTH_SECRET: z.string().min(16).optional(),
  SESSION_MAX_AGE_SECONDS: z.coerce.number().int().positive().default(28800),
  SETTINGS_ENCRYPTION_KEY: z.string().optional(),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_PATH: z.string().default("./storage/private"),
  QUARANTINE_STORAGE_PATH: z.string().default("./storage/quarantine"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default(""),
  S3_ENDPOINT: z.string().default(""),
  S3_FORCE_PATH_STYLE: z.coerce.boolean().default(false),
  S3_ACCESS_KEY_ID: z.string().default(""),
  S3_SECRET_ACCESS_KEY: z.string().default(""),
  S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(120),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().positive().default(250),
  TRASH_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  DEFAULT_ORG_QUOTA_GB: z.coerce.number().positive().default(100),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.coerce.boolean().default(false),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  SMTP_FROM_NAME: z.string().default("Asset Management"),
  SMTP_FROM_EMAIL: z.string().default("noreply@example.com"),
  MALWARE_SCAN_MODE: z.enum(["none", "clamav"]).default("none"),
  CLAMAV_HOST: z.string().default("127.0.0.1"),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
});

export function getEnv() {
  return envSchema.parse(process.env);
}
