import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { loadSettingsSnapshot } from "@/features/settings/settings-service";
import { EmailSettingsClient } from "@/features/settings/settings-client";
import { requirePageAuth } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Email Settings",
};

async function EmailSettingsGate() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin) redirect("/unauthorized");
  const snapshot = await loadSettingsSnapshot(true);
  return <EmailSettingsClient initial={snapshot} />;
}

export default function EmailSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <EmailSettingsGate />
    </Suspense>
  );
}
