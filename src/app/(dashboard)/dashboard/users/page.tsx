import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { UsersClient } from "@/features/users/users-client";

export const metadata: Metadata = {
  title: "Users",
};

async function UsersPageContent() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin && !ctx.isAdmin && !hasSystemPermission(ctx, "users.view")) {
    redirect("/unauthorized");
  }

  const [roles, departments] = await Promise.all([
    prisma.role.findMany({
      orderBy: { priority: "desc" },
      select: { id: true, name: true },
    }),
    prisma.department.findMany({
      where: {
        isActive: true,
        ...(ctx.isSuperAdmin
          ? {}
          : { id: { in: [...new Set([...ctx.departmentIds, ...ctx.managedDepartmentIds])] } }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const canManage = ctx.isSuperAdmin || ctx.isAdmin || hasSystemPermission(ctx, "users.manage");
  return <UsersClient roles={roles} departments={departments} canManage={canManage} />;
}

export default function UsersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <UsersPageContent />
    </Suspense>
  );
}
