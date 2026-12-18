import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type {
  StorageObjectStream,
  StorageProviderAdapter,
  StoragePutResult,
} from "@/lib/storage/provider";

export class LocalPrivateStorageProvider implements StorageProviderAdapter {
  readonly type = "LOCAL" as const;
  private readonly baseDir: string;

  constructor(basePath?: string) {
    this.baseDir = path.resolve(
      /*turbopackIgnore: true*/
      process.cwd(),
      basePath || process.env.LOCAL_STORAGE_PATH || "./storage/private",
    );
  }

  private resolveSafePath(key: string): string {
    const cleaned = key.replace(/^\/+/, "").replace(/\\/g, "/");
    if (!cleaned || cleaned.includes("..") || path.isAbsolute(cleaned)) {
      throw new Error("Invalid storage key: path traversal blocked.");
    }
    const target = path.resolve(this.baseDir, cleaned);
    const baseWithSep = this.baseDir.endsWith(path.sep)
      ? this.baseDir
      : `${this.baseDir}${path.sep}`;
    if (!target.startsWith(baseWithSep)) {
      throw new Error("Resolved storage path escapes private root.");
    }
    return target;
  }

  async putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<StoragePutResult> {
    const targetPath = this.resolveSafePath(params.key);
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    const tempPath = `${targetPath}.tmp-${Date.now()}`;
    await fsp.writeFile(tempPath, params.body);
    await fsp.rename(tempPath, targetPath);
    return {
      storageKey: params.key,
      sizeBytes: params.body.byteLength,
    };
  }

  async getObjectStream(key: string): Promise<StorageObjectStream> {
    const targetPath = this.resolveSafePath(key);
    const stat = await fsp.stat(targetPath);
    return {
      stream: fs.createReadStream(targetPath),
      contentLength: stat.size,
    };
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(key);
    return fsp.readFile(targetPath);
  }

  async deleteObject(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await fsp.rm(targetPath, { force: true });
  }

  async getSignedDownloadUrl(): Promise<string | null> {
    // Local storage streams directly through the authorized API endpoint.
    return null;
  }
}
