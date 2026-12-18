import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { FoldersClient } from "@/features/folders/folders-client";

export const metadata: Metadata = {
  title: "Folders",
};

async function FoldersContent() {
  const { ctx } = await requirePageAuth();
  const departments = await prisma.department.findMany({
    where: {
      isActive: true,
      ...(ctx.isSuperAdmin
        ? {}
        : { id: { in: [...new Set([...ctx.departmentIds, ...ctx.managedDepartmentIds])] } }),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  return <FoldersClient departments={departments} />;
}

export default function FoldersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-12 w-64 rounded-xl" />
          <div className="grid gap-4 sm:grid-cols-3">
            <Skeleton className="h-44 rounded-3xl" />
            <Skeleton className="h-44 rounded-3xl" />
            <Skeleton className="h-44 rounded-3xl" />
          </div>
        </div>
      }
    >
      <FoldersContent />
    </Suspense>
  );
}
