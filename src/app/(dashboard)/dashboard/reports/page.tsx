import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { ReportsClient } from "@/features/reports/reports-client";

export const metadata: Metadata = {
  title: "Reports",
};

async function ReportsGate() {
  const { ctx } = await requirePageAuth();
  if (
    !ctx.isSuperAdmin &&
    !ctx.isAdmin &&
    !hasSystemPermission(ctx, "reports.view")
  ) {
    redirect("/unauthorized");
  }

  const [departments, users] = await Promise.all([
    prisma.department.findMany({
      where: ctx.isSuperAdmin
        ? { isActive: true }
        : { id: { in: ctx.managedDepartmentIds } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.user.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: { name: "asc" },
      take: 100,
      select: { id: true, name: true },
    }),
  ]);

  return <ReportsClient departments={departments} users={users} />;
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <ReportsGate />
    </Suspense>
  );
}
