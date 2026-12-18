import { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  StorageObjectStream,
  StorageProviderAdapter,
  StoragePutResult,
} from "@/lib/storage/provider";

export interface S3ProviderConfig {
  region: string;
  bucket: string;
  endpoint?: string;
  forcePathStyle?: boolean;
  accessKeyId: string;
  secretAccessKey: string;
  signedUrlTtlSeconds?: number;
}

export class S3StorageProvider implements StorageProviderAdapter {
  readonly type = "S3" as const;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly defaultTtl: number;

  constructor(config: S3ProviderConfig) {
    if (!config.bucket) {
      throw new Error("S3 bucket name is required.");
    }
    this.bucket = config.bucket;
    this.defaultTtl = config.signedUrlTtlSeconds ?? 120;
    this.client = new S3Client({
      region: config.region || "us-east-1",
      endpoint: config.endpoint || undefined,
      forcePathStyle: Boolean(config.forcePathStyle),
      credentials:
        config.accessKeyId && config.secretAccessKey
          ? {
              accessKeyId: config.accessKeyId,
              secretAccessKey: config.secretAccessKey,
            }
          : undefined,
    });
  }

  async putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<StoragePutResult> {
    const res = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.key,
        Body: params.body,
        ContentType: params.contentType,
      }),
    );
    return {
      storageKey: params.key,
      sizeBytes: params.body.byteLength,
      etag: res.ETag,
    };
  }

  async getObjectStream(key: string): Promise<StorageObjectStream> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
    const body = res.Body;
    if (!body) {
      throw new Error("S3 returned empty object body.");
    }
    const stream =
      body instanceof Readable
        ? body
        : Readable.fromWeb(body.transformToWebStream() as never);
    return {
      stream,
      contentLength: res.ContentLength,
    };
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
    if (!res.Body) {
      throw new Error("S3 returned empty object body.");
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }

  async getSignedDownloadUrl(params: {
    key: string;
    fileName: string;
    mimeType: string;
    inline?: boolean;
    expiresInSeconds?: number;
  }): Promise<string> {
    const disposition = params.inline ? "inline" : "attachment";
    const safeName = params.fileName.replace(/["\\]/g, "_");
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ResponseContentType: params.mimeType,
      ResponseContentDisposition: `${disposition}; filename="${safeName}"`,
    });
    return getSignedUrl(this.client, command, {
      expiresIn: params.expiresInSeconds ?? this.defaultTtl,
    });
  }
}
