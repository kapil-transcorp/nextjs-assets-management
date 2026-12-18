import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { SYSTEM_ROLE_SLUGS } from "@/config/constants";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { CreateUserForm } from "@/features/users/create-user-form";

export const metadata: Metadata = {
  title: "Create or Invite User",
};

async function CreateUserContent() {
  const { ctx } = await requirePageAuth();
  if (!ctx.isSuperAdmin && !ctx.isAdmin && !hasSystemPermission(ctx, "users.manage")) {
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

  return <CreateUserForm roles={roles} departments={departments} />;
}

export default function CreateUserPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <CreateUserContent />
    </Suspense>
  );
}
