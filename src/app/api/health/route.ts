import { prisma } from "@/lib/database/prisma";
import { jsonOk } from "@/lib/http/api-response";

export async function GET() {
  let database = "ok";
  let maintenanceMode = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "general.branding" },
      select: { value: true },
    });
    if (setting?.value && typeof setting.value === "object") {
      maintenanceMode = Boolean(
        (setting.value as Record<string, unknown>).maintenanceMode,
      );
    }
  } catch {
    database = "unreachable";
  }

  return jsonOk(
    {
      status: database === "ok" ? "ok" : "degraded",
      database,
      maintenanceMode,
      timestamp: new Date().toISOString(),
    },
    database === "ok" ? 200 : 503,
  );
}
