import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

const globalForPrisma = globalThis as unknown as {
  __prisma?: PrismaClient;
  __cfPrismaMap?: WeakMap<object, PrismaClient>;
};

function getCloudflareContext():
  | { env?: Record<string, unknown> }
  | undefined {
  return (
    globalThis as Record<
      symbol,
      { env?: Record<string, unknown> } | undefined
    >
  )[CLOUDFLARE_CONTEXT_SYMBOL];
}

function createPrismaClient(
  connectionStringOverride?: string,
  forWorkerRequest = false,
): PrismaClient {
  const connectionString =
    connectionStringOverride || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env before accessing the database.",
    );
  }
  const adapter = new PrismaPg(
    forWorkerRequest
      ? {
          connectionString,
          max: 3,
          idleTimeoutMillis: 500,
          allowExitOnIdle: true,
        }
      : {
          connectionString,
          max: 5,
          idleTimeoutMillis: 20000,
          connectionTimeoutMillis: 10000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
        },
  );
  return new PrismaClient({
    adapter,
    log:
      process.env.NODE_ENV === "development"
        ? ["error", "warn"]
        : ["error"],
  });
}

function getOrCreatePrismaClient(): PrismaClient {
  const cfContext = getCloudflareContext();
  if (cfContext && typeof cfContext === "object") {
    // Cloudflare Workers isolate I/O per request; reusing a module-global pg.Pool
    // across requests triggers cross-request I/O errors and hangs.
    if (!globalForPrisma.__cfPrismaMap) {
      globalForPrisma.__cfPrismaMap = new WeakMap();
    }
    let client = globalForPrisma.__cfPrismaMap.get(cfContext);
    if (!client) {
      const cfDbUrl =
        typeof cfContext.env?.DATABASE_URL === "string"
          ? cfContext.env.DATABASE_URL
          : undefined;
      client = createPrismaClient(cfDbUrl, true);
      globalForPrisma.__cfPrismaMap.set(cfContext, client);
    }
    return client;
  }

  if (!globalForPrisma.__prisma) {
    globalForPrisma.__prisma = createPrismaClient();
  }
  return globalForPrisma.__prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getOrCreatePrismaClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
