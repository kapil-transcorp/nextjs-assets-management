import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { loadSettingsSnapshot } from "@/features/settings/settings-service";
import { GeneralSettingsClient } from "@/features/settings/settings-client";
import { requirePageAuth } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "General Settings",
};

async function GeneralSettingsGate() {
  const { ctx } = await requirePageAuth();
  const snapshot = await loadSettingsSnapshot(ctx.isSuperAdmin);
  return <GeneralSettingsClient initial={snapshot} isSuperAdmin={ctx.isSuperAdmin} />;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <GeneralSettingsGate />
    </Suspense>
  );
}
