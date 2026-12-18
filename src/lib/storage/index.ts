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
  const envWantsS3 =
    process.env.STORAGE_PROVIDER === "s3" && Boolean(process.env.S3_BUCKET);

  const dbProvider = providerId
    ? await prisma.storageProvider.findUnique({ where: { id: providerId } })
    : (await prisma.storageProvider.findFirst({
        where: envWantsS3
          ? { type: "S3", isActive: true }
          : { isDefault: true, isActive: true },
        orderBy: { isDefault: "desc" },
      })) ??
      (await prisma.storageProvider.findFirst({
        where: { isDefault: true, isActive: true },
      }));

  if (dbProvider?.type === "S3") {
    const cfg = (dbProvider.config as Record<string, unknown>) ?? {};
    return {
      providerId: dbProvider.id,
      adapter: new S3StorageProvider({
        region: String(process.env.S3_REGION || cfg.region || "auto"),
        bucket: String(process.env.S3_BUCKET || cfg.bucket || ""),
        endpoint: String(process.env.S3_ENDPOINT || cfg.endpoint || ""),
        forcePathStyle: Boolean(
          process.env.S3_FORCE_PATH_STYLE !== undefined
            ? process.env.S3_FORCE_PATH_STYLE === "true"
            : cfg.forcePathStyle,
        ),
        accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
        signedUrlTtlSeconds: Number(process.env.S3_SIGNED_URL_TTL_SECONDS || 120),
      }),
    };
  }

  if (!providerId && envWantsS3 && process.env.S3_BUCKET) {
    return {
      providerId: null,
      adapter: new S3StorageProvider({
        region: process.env.S3_REGION || "auto",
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
