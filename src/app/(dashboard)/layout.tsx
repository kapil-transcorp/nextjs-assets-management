import { Suspense, type ReactNode } from "react";
import { requirePageAuth } from "@/lib/auth/session";
import { getShellData } from "@/lib/services/shell-data";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Skeleton } from "@/components/base/skeleton/skeleton";

async function AuthenticatedDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const auth = await requirePageAuth();
  const shell = await getShellData(auth);
  return <DashboardShell shell={shell}>{children}</DashboardShell>;
}

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen gap-4 bg-background-full p-4">
          <Skeleton className="hidden h-[calc(100vh-32px)] w-[260px] rounded-3xl lg:block" />
          <div className="flex flex-1 flex-col gap-4">
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-3xl" />
            <Skeleton className="h-80 w-full rounded-3xl" />
          </div>
        </div>
      }
    >
      <AuthenticatedDashboardLayout>{children}</AuthenticatedDashboardLayout>
    </Suspense>
  );
}
