import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { buildAccessibleFolderWhere } from "@/lib/permissions/evaluator";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { AssetsTableClient } from "@/features/assets/assets-table-client";

export const metadata: Metadata = {
  title: "All Assets",
};

async function AllAssetsContent() {
  const { ctx } = await requirePageAuth();
  const folderWhere = await buildAccessibleFolderWhere(ctx);

  const [departments, folders] = await Promise.all([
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
    prisma.folder.findMany({
      where: { ...folderWhere, isDeleted: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <AssetsTableClient
      title="All Assets"
      description="Search, filter, preview, download, and manage authorized enterprise files."
      scope="all"
      departments={departments}
      folders={folders}
    />
  );
}

export default function AllAssetsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-12 w-64 rounded-xl" />
          <Skeleton className="h-96 w-full rounded-3xl" />
        </div>
      }
    >
      <AllAssetsContent />
    </Suspense>
  );
}
