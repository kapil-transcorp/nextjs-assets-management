import { jsonError } from "@/lib/http/api-response";

export async function GET() {
  return jsonError("Sharing functionality is disabled.", 410);
}

export async function POST() {
  return jsonError("Sharing functionality is disabled.", 410);
}

export async function DELETE() {
  return jsonError("Sharing functionality is disabled.", 410);
}
