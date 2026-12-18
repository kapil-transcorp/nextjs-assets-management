import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { FoldersClient } from "@/features/folders/folders-client";

export const metadata: Metadata = {
  title: "Folder Details",
};

async function FolderDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ ctx }, { id }] = await Promise.all([requirePageAuth(), params]);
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

  return <FoldersClient currentFolderId={id} departments={departments} />;
}

export default function FolderDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-12 w-64 rounded-xl" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
      }
    >
      <FolderDetailContent params={props.params} />
    </Suspense>
  );
}
