import type { Readable } from "node:stream";

export interface StoragePutResult {
  storageKey: string;
  sizeBytes: number;
  etag?: string;
}

export interface StorageObjectStream {
  stream: Readable;
  contentLength?: number;
}

export interface StorageProviderAdapter {
  readonly type: "LOCAL" | "S3";
  putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<StoragePutResult>;
  getObjectStream(key: string): Promise<StorageObjectStream>;
  getObjectBuffer(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
  getSignedDownloadUrl(params: {
    key: string;
    fileName: string;
    mimeType: string;
    inline?: boolean;
    expiresInSeconds?: number;
  }): Promise<string | null>;
}
