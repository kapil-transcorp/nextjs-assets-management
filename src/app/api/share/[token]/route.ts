import { jsonError } from "@/lib/http/api-response";

export async function GET() {
  return jsonError("Share links are disabled.", 410);
}

export async function POST() {
  return jsonError("Share links are disabled.", 410);
}
