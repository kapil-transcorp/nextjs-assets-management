import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/http/api-response";

const GONE_MESSAGE =
  "Access requests are disabled; all workspace documents are visible to all authenticated users and admins.";

export async function GET() {
  try {
    await requireApiAuth();
    return jsonError(GONE_MESSAGE, 410);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST() {
  try {
    await requireApiAuth();
    return jsonError(GONE_MESSAGE, 410);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH() {
  try {
    await requireApiAuth();
    return jsonError(GONE_MESSAGE, 410);
  } catch (error) {
    return handleApiError(error);
  }
}
