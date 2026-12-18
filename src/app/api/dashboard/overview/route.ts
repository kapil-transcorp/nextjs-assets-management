import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import {
  getDashboardOverviewData,
  type OverviewRangePreset,
} from "@/features/dashboard/overview-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireApiAuth();
    const presetParam = request.nextUrl.searchParams.get("preset") || "30d";
    const preset: OverviewRangePreset =
      presetParam === "7d" ||
      presetParam === "30d" ||
      presetParam === "90d" ||
      presetParam === "custom"
        ? presetParam
        : "30d";
    const from = request.nextUrl.searchParams.get("from") || undefined;
    const to = request.nextUrl.searchParams.get("to") || undefined;

    const data = await getDashboardOverviewData(auth, preset, from, to);
    return jsonOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}
