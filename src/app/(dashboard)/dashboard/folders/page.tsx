import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { listAccessibleFolders } from "@/lib/services/folder-service";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { FoldersClient } from "@/features/folders/folders-client";

export const metadata: Metadata = {
  title: "Folders",
};

async function FoldersContent() {
  const { ctx } = await requirePageAuth();
  const initialTreeFolders = await listAccessibleFolders(ctx, { tree: true });

  return (
    <FoldersClient
      departments={[]}
      initialTreeFolders={initialTreeFolders}
    />
  );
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
