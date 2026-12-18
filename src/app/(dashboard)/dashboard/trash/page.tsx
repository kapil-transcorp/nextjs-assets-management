import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageAuth } from "@/lib/auth/session";
import { hasSystemPermission } from "@/lib/permissions/evaluator";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { TrashClient } from "@/features/assets/trash-client";

export const metadata: Metadata = {
  title: "Trash",
};

async function TrashGate() {
  const { ctx } = await requirePageAuth();
  const canPurge = ctx.isSuperAdmin || hasSystemPermission(ctx, "trash.purge");
  return <TrashClient canPurge={canPurge} />;
}

export default function TrashPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <TrashGate />
    </Suspense>
  );
}
