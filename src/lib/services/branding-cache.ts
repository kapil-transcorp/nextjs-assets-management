import { prisma } from "@/lib/database/prisma";
import { DEFAULT_APP_NAME } from "@/config/constants";

export interface CachedBrandingState {
  appName: string;
  organizationName: string;
  logoUrl: string | null;
  maintenanceMode: boolean;
  maintenanceMessage?: string;
}

const CACHE_TTL_MS = 30_000;

let cachedState: { value: CachedBrandingState; expiresAt: number } | null = null;
let inflightLoad: Promise<CachedBrandingState> | null = null;

export function invalidateBrandingCache(): void {
  cachedState = null;
}

export async function getCachedBrandingState(): Promise<CachedBrandingState> {
  const now = Date.now();
  if (cachedState && cachedState.expiresAt > now) {
    return cachedState.value;
  }
  if (inflightLoad) {
    return inflightLoad;
  }

  inflightLoad = (async () => {
    try {
      const setting = await prisma.systemSetting.findUnique({
        where: { key: "general.branding" },
        select: { value: true },
      });
      const val =
        (setting?.value as Record<string, unknown> | null) ?? {};
      const state: CachedBrandingState = {
        appName:
          typeof val.appName === "string" && val.appName.trim()
            ? val.appName
            : DEFAULT_APP_NAME,
        organizationName:
          typeof val.organizationName === "string" &&
          val.organizationName.trim()
            ? val.organizationName
            : "Enterprise Corp",
        logoUrl: typeof val.logoUrl === "string" ? val.logoUrl : null,
        maintenanceMode: Boolean(val.maintenanceMode),
        maintenanceMessage:
          typeof val.maintenanceMessage === "string" &&
          val.maintenanceMessage.trim()
            ? val.maintenanceMessage.trim()
            : undefined,
      };
      cachedState = { value: state, expiresAt: Date.now() + CACHE_TTL_MS };
      return state;
    } catch {
      return {
        appName: DEFAULT_APP_NAME,
        organizationName: "Enterprise Corp",
        logoUrl: null,
        maintenanceMode: false,
      };
    } finally {
      inflightLoad = null;
    }
  })();

  return inflightLoad;
}
