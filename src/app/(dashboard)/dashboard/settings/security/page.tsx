import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { loadSettingsSnapshot } from "@/features/settings/settings-service";
import { SecuritySettingsClient } from "@/features/settings/settings-client";
import { requirePageAuth } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Security Settings",
};

async function SecuritySettingsGate() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin) redirect("/unauthorized");
  const snapshot = await loadSettingsSnapshot(true);
  return <SecuritySettingsClient initial={snapshot} />;
}

export default function SecuritySettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <SecuritySettingsGate />
    </Suspense>
  );
}
