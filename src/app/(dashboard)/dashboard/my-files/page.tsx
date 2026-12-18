import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { buildAccessibleFolderWhere } from "@/lib/permissions/evaluator";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { AssetsTableClient } from "@/features/assets/assets-table-client";

export const metadata: Metadata = {
  title: "My Files",
};

async function MyFilesContent() {
  const { ctx } = await requirePageAuth();
  const folderWhere = await buildAccessibleFolderWhere(ctx);

  const [departments, folders] = await Promise.all([
    prisma.department.findMany({
      where: { isActive: true },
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
      title="My Files"
      description="Files uploaded and owned by your account."
      scope="my-files"
      departments={departments}
      folders={folders}
    />
  );
}

export default function MyFilesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <MyFilesContent />
    </Suspense>
  );
}
