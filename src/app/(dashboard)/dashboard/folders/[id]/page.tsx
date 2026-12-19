import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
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
  const [, { id }] = await Promise.all([requirePageAuth(), params]);
  return <FoldersClient currentFolderId={id} departments={[]} />;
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
