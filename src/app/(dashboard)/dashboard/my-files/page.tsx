import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { listAccessibleFilesPage } from "@/lib/services/file-list-service";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { AssetsTableClient } from "@/features/assets/assets-table-client";

export const metadata: Metadata = {
  title: "My Files",
};

async function MyFilesContent() {
  const { ctx } = await requirePageAuth();

  const [folders, initialData] = await Promise.all([
    prisma.folder.findMany({
      where: { isDeleted: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    listAccessibleFilesPage(ctx, { scope: "my-files", page: 1, pageSize: 15 }),
  ]);

  return (
    <AssetsTableClient
      title="My Files"
      description="Files uploaded and owned by your account."
      scope="my-files"
      departments={[]}
      folders={folders}
      initialData={initialData}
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
