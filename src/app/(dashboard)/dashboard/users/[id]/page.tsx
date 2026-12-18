import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { SYSTEM_ROLE_SLUGS } from "@/config/constants";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { UserDetailClient } from "@/features/users/user-detail-client";

export const metadata: Metadata = {
  title: "User Details",
};

async function UserDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ ctx }, { id }] = await Promise.all([requirePageAuth(), params]);
  if (
    !ctx.isSuperAdmin &&
    !ctx.isAdmin &&
    ctx.userId !== id &&
    !hasSystemPermission(ctx, "users.view")
  ) {
    redirect("/unauthorized");
  }

  const [roles, departments] = await Promise.all([
    prisma.role.findMany({
      where: ctx.isSuperAdmin
        ? {}
        : {
            slug: { not: SYSTEM_ROLE_SLUGS.SUPER_ADMIN },
            priority: { lt: ctx.maxRolePriority },
          },
      orderBy: { priority: "desc" },
      select: { id: true, name: true },
    }),
    prisma.department.findMany({
      where: {
        isActive: true,
        ...(ctx.isSuperAdmin ? {} : { id: { in: ctx.managedDepartmentIds } }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const canManage =
    ctx.isSuperAdmin || ctx.isAdmin || hasSystemPermission(ctx, "users.manage");

  return (
    <UserDetailClient
      userId={id}
      roles={roles}
      departments={departments}
      canManage={canManage}
    />
  );
}

export default function UserDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <UserDetailContent params={props.params} />
    </Suspense>
  );
}
