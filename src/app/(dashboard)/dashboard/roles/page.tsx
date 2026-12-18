import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageAuth } from "@/lib/auth/session";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { RolesClient } from "@/features/permissions/roles-client";

export const metadata: Metadata = {
  title: "Roles & Permissions",
};

async function RolesGate() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin && !hasSystemPermission(ctx, "roles.manage")) {
    redirect("/unauthorized");
  }
  return <RolesClient />;
}

export default function RolesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <RolesGate />
    </Suspense>
  );
}
