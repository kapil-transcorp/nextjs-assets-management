import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { OverviewClient } from "@/features/dashboard/overview-client";
import { getDashboardOverviewData } from "@/features/dashboard/overview-service";

export const metadata: Metadata = {
  title: "Overview",
};

async function OverviewContent() {
  const auth = await requirePageAuth();
  const data = await getDashboardOverviewData(auth, "30d");
  return <OverviewClient initialData={data} />;
}

export default function DashboardOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6">
          <Skeleton className="h-12 w-72 rounded-xl" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Skeleton className="h-[132px] rounded-2xl" />
            <Skeleton className="h-[132px] rounded-2xl" />
            <Skeleton className="h-[132px] rounded-2xl" />
            <Skeleton className="h-[132px] rounded-2xl" />
          </div>
          <Skeleton className="h-80 rounded-3xl" />
        </div>
      }
    >
      <OverviewContent />
    </Suspense>
  );
}
