import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { FileDetailClient } from "@/features/assets/file-detail-client";

export const metadata: Metadata = {
  title: "File Details",
};

async function FileDetailGate({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageAuth();
  const { id } = await params;
  return <FileDetailClient fileId={id} />;
}

export default function FileDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-12 w-64 rounded-xl" />
          <Skeleton className="h-[520px] w-full rounded-3xl" />
        </div>
      }
    >
      <FileDetailGate params={props.params} />
    </Suspense>
  );
}
