import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { AuditLogsClient } from "@/features/audit/audit-logs-client";
import { requirePageAuth } from "@/lib/auth/session";
import { hasSystemPermission } from "@/lib/permissions/evaluator";

export const metadata: Metadata = {
  title: "Activity & Audit Logs",
};

async function AuditLogsGate() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin && !ctx.isAdmin && !hasSystemPermission(ctx, "audit.view")) {
    redirect("/unauthorized");
  }
  return <AuditLogsClient />;
}

export default function ActivityLogsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <AuditLogsGate />
    </Suspense>
  );
}
