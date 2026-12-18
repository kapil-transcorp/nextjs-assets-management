import { prisma } from "@/lib/database/prisma";
import { LocalPrivateStorageProvider } from "@/lib/storage/local-provider";
import type { StorageProviderAdapter } from "@/lib/storage/provider";
import { S3StorageProvider } from "@/lib/storage/s3-provider";

export async function getStorageProvider(
  providerId?: string | null,
): Promise<{
  providerId: string | null;
  adapter: StorageProviderAdapter;
}> {
  const dbProvider = providerId
    ? await prisma.storageProvider.findUnique({ where: { id: providerId } })
    : await prisma.storageProvider.findFirst({
        where: { isDefault: true, isActive: true },
      });

  if (dbProvider?.type === "S3") {
    const cfg = (dbProvider.config as Record<string, unknown>) ?? {};
    return {
      providerId: dbProvider.id,
      adapter: new S3StorageProvider({
        region: String(cfg.region || process.env.S3_REGION || "us-east-1"),
        bucket: String(cfg.bucket || process.env.S3_BUCKET || ""),
        endpoint: String(cfg.endpoint || process.env.S3_ENDPOINT || ""),
        forcePathStyle: Boolean(
          cfg.forcePathStyle ?? process.env.S3_FORCE_PATH_STYLE === "true",
        ),
        accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
        signedUrlTtlSeconds: Number(process.env.S3_SIGNED_URL_TTL_SECONDS || 120),
      }),
    };
  }

  if (process.env.STORAGE_PROVIDER === "s3" && process.env.S3_BUCKET) {
    return {
      providerId: dbProvider?.id ?? null,
      adapter: new S3StorageProvider({
        region: process.env.S3_REGION || "us-east-1",
        bucket: process.env.S3_BUCKET,
        endpoint: process.env.S3_ENDPOINT || "",
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
        accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
        signedUrlTtlSeconds: Number(process.env.S3_SIGNED_URL_TTL_SECONDS || 120),
      }),
    };
  }

  const localCfg = (dbProvider?.config as Record<string, unknown> | null) ?? {};
  return {
    providerId: dbProvider?.id ?? null,
    adapter: new LocalPrivateStorageProvider(
      typeof localCfg.basePath === "string" ? localCfg.basePath : undefined,
    ),
  };
}
