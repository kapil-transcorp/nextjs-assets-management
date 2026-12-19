import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { listAccessibleFilesPage } from "@/lib/services/file-list-service";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { AssetsTableClient } from "@/features/assets/assets-table-client";

export const metadata: Metadata = {
  title: "All Assets",
};

async function AllAssetsContent() {
  const { ctx } = await requirePageAuth();

  const [folders, initialData] = await Promise.all([
    prisma.folder.findMany({
      where: { isDeleted: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    listAccessibleFilesPage(ctx, { scope: "all", page: 1, pageSize: 15 }),
  ]);

  return (
    <AssetsTableClient
      title="All Assets"
      description="Search, filter, preview, download, and manage authorized enterprise files."
      scope="all"
      departments={[]}
      folders={folders}
      initialData={initialData}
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
