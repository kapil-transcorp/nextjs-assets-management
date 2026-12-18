import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { RiHistoryLine } from "@remixicon/react";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { Chip } from "@/components/base/badges/chip";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes, formatRelativeTime } from "@/utils/format";

export const metadata: Metadata = {
  title: "Recent Files",
};

async function RecentContent() {
  const { user } = await requirePageAuth();

  const activities = await prisma.recentActivity.findMany({
    where: {
      userId: user.id,
      file: { isDeleted: false },
    },
    orderBy: { occurredAt: "desc" },
    take: 60,
    include: {
      file: {
        select: {
          id: true,
          name: true,
          extension: true,
          mimeType: true,
          sizeBytes: true,
          folder: { select: { name: true } },
        },
      },
    },
  });

  const viewed = activities.filter((a) => a.actionType === "VIEWED");
  const downloaded = activities.filter((a) => a.actionType === "DOWNLOADED");
  const uploaded = activities.filter((a) => a.actionType === "UPLOADED");

  const renderSection = (
    title: string,
    list: typeof activities,
  ) => (
    <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-title-3-semibold text-text-primary">{title}</h2>
        <Chip variant="caption" color="soft">{list.length}</Chip>
      </div>
      {list.length === 0 ? (
        <p className="py-6 text-center text-body-regular text-text-tertiary">
          No activity recorded yet.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {list.slice(0, 12).map((act) => (
            <Link
              key={act.id}
              href={`/dashboard/files/${act.file.id}`}
              className="flex items-center justify-between gap-3 rounded-xl p-2 hover:bg-background-secondary-hover"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <FileTypeIcon
                  extension={act.file.extension}
                  mimeType={act.file.mimeType}
                  size="sm"
                />
                <span className="min-w-0">
                  <span className="block truncate text-body-2-medium text-text-primary">
                    {act.file.name}
                  </span>
                  <span className="block text-caption-1-regular text-text-tertiary">
                    {act.file.folder?.name ?? "Root"} · {formatBytes(Number(act.file.sizeBytes))}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-caption-2-regular text-text-tertiary">
                {formatRelativeTime(act.occurredAt)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Recent Files"
        description="Your recently viewed, downloaded, and uploaded files across authorized folders."
      />
      {activities.length === 0 ? (
        <EmptyState
          icon={RiHistoryLine}
          title="No recent file activity"
          description="Files you upload, preview, or download will appear here."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {renderSection("Recently viewed", viewed)}
          {renderSection("Recently downloaded", downloaded)}
          {renderSection("Recently uploaded", uploaded)}
        </div>
      )}
    </div>
  );
}

export default function RecentFilesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <RecentContent />
    </Suspense>
  );
}
