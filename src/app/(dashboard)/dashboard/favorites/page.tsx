import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { RiFolderLine, RiStarLine } from "@remixicon/react";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { Chip } from "@/components/base/badges/chip";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes, formatDate } from "@/utils/format";

export const metadata: Metadata = {
  title: "Favorites",
};

async function FavoritesContent() {
  const { user } = await requirePageAuth();

  const favorites = await prisma.favorite.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      folder: {
        select: {
          id: true,
          name: true,
          isDeleted: true,
          updatedAt: true,
          _count: { select: { files: { where: { isDeleted: false } } } },
        },
      },
      file: {
        select: {
          id: true,
          name: true,
          extension: true,
          mimeType: true,
          sizeBytes: true,
          isDeleted: true,
          updatedAt: true,
          folder: { select: { name: true } },
        },
      },
    },
  });

  const favFolders = favorites.filter((f) => f.folder && !f.folder.isDeleted);
  const favFiles = favorites.filter((f) => f.file && !f.file.isDeleted);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Favorites"
        description="Quick access to your starred folders and digital assets."
      />

      {favFolders.length === 0 && favFiles.length === 0 ? (
        <EmptyState
          icon={RiStarLine}
          title="No favorites yet"
          description="Star folders or files anywhere in the platform to pin them here."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-title-3-semibold text-text-primary">Favorite folders</h2>
              <Chip variant="caption" color="soft">{favFolders.length}</Chip>
            </div>
            {favFolders.length === 0 ? (
              <p className="py-4 text-body-regular text-text-tertiary">No starred folders.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {favFolders.map((item) => (
                  <Link
                    key={item.id}
                    href={`/dashboard/folders/${item.folder!.id}`}
                    className="flex items-center justify-between rounded-xl p-2.5 hover:bg-background-secondary-hover"
                  >
                    <span className="flex items-center gap-2.5 text-body-2-medium text-text-primary">
                      <RiFolderLine className="size-4 text-accent-600" aria-hidden />
                      {item.folder!.name}
                    </span>
                    <span className="text-caption-1-regular text-text-tertiary">
                      {item.folder!._count.files} files · {formatDate(item.folder!.updatedAt)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-title-3-semibold text-text-primary">Favorite files</h2>
              <Chip variant="caption" color="soft">{favFiles.length}</Chip>
            </div>
            {favFiles.length === 0 ? (
              <p className="py-4 text-body-regular text-text-tertiary">No starred files.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {favFiles.map((item) => (
                  <Link
                    key={item.id}
                    href={`/dashboard/files/${item.file!.id}`}
                    className="flex items-center justify-between rounded-xl p-2.5 hover:bg-background-secondary-hover"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <FileTypeIcon
                        extension={item.file!.extension}
                        mimeType={item.file!.mimeType}
                        size="sm"
                      />
                      <span className="truncate text-body-2-medium text-text-primary">
                        {item.file!.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-caption-1-regular text-text-tertiary">
                      {formatBytes(Number(item.file!.sizeBytes))}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function FavoritesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <FavoritesContent />
    </Suspense>
  );
}
