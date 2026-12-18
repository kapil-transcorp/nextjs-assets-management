import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  MaintenanceModeError,
  UnauthenticatedError,
} from "@/lib/auth/session";
import {
  AuthorizationError,
  NotFoundError,
} from "@/lib/permissions/evaluator";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    { error: message, ...(details ? { details } : {}) },
    { status },
  );
}

export function handleApiError(error: unknown) {
  unstable_rethrow(error);
  if (error instanceof UnauthenticatedError) {
    return jsonError(error.message, 401);
  }
  if (error instanceof MaintenanceModeError) {
    return jsonError(error.message, 503);
  }
  if (error instanceof AuthorizationError) {
    return jsonError(error.message, 403);
  }
  if (error instanceof NotFoundError) {
    return jsonError(error.message, 404);
  }
  if (error instanceof ZodError) {
    return jsonError("Validation failed.", 400, error.flatten());
  }
  if (
    error instanceof Error &&
    "status" in error &&
    typeof (error as { status?: unknown }).status === "number"
  ) {
    return jsonError(error.message, (error as { status: number }).status);
  }

  console.error("[api] Unexpected error:", error);
  return jsonError("An unexpected internal error occurred.", 500);
}
