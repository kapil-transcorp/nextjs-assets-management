import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { AssetPoliciesSettingsClient } from "@/features/settings/settings-client";
import { loadSettingsSnapshot } from "@/features/settings/settings-service";
import { requirePageAuth } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Upload & Asset Policies",
};

async function PoliciesSettingsGate() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin) redirect("/unauthorized");
  const snapshot = await loadSettingsSnapshot(true);
  return <AssetPoliciesSettingsClient initial={snapshot} />;
}

export default function AssetPoliciesSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <PoliciesSettingsGate />
    </Suspense>
  );
}
