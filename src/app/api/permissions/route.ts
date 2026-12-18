import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/http/api-response";

const GONE_MESSAGE =
  "Per-document and per-folder permission rules are disabled; all workspace documents are visible to all users and admins.";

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

export async function DELETE() {
  try {
    await requireApiAuth();
    return jsonError(GONE_MESSAGE, 410);
  } catch (error) {
    return handleApiError(error);
  }
}
