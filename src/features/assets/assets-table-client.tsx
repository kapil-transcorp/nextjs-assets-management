"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  RiDeleteBinLine,
  RiDownload2Line,
  RiEditLine,
  RiEyeLine,
  RiFileCopyLine,
  RiFolderTransferLine,
  RiGridLine,
  RiLayoutColumnLine,
  RiListCheck,
  RiMore2Fill,
  RiStarFill,
  RiStarLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import {
  Dropdown,
  DropdownDivider,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import {
  AlertDialog,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Pagination } from "@/components/base/pagination/pagination";
import { SearchField } from "@/components/base/search-field/search-field";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/base/table/table";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { FileUploadModal } from "@/components/shared/file-upload-modal";
import { DEFAULT_ALLOWED_EXTENSIONS } from "@/config/constants";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setAssetsViewMode } from "@/store/slices/ui-slice";
import {
  fetchAssetsPage,
  hydrateAssetPage,
  invalidateAssets,
  toggleAssetFavoriteInCache,
  WORKSPACE_CACHE_TTL_MS,
} from "@/store/slices/workspace-slice";
import { formatBytes, formatDate } from "@/utils/format";

export interface AssetRow {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  currentVersionNumber: number;
  folderId: string | null;
  folderName: string;
  departmentId: string | null;
  departmentName: string | null;
  ownerId: string;
  ownerName: string;
  accessStatus: string;
  isFavorite: boolean;
  tags: { id: string; name: string; color: string }[];
  createdAt: string;
  updatedAt: string;
  allowedActions: string[];
}

export interface AssetsTableClientProps {
  title: string;
  description: string;
  scope?: "all" | "my-files" | "shared" | "recent" | "favorites";
  departments: { id: string; name: string }[];
  folders: { id: string; name: string }[];
  allowUpload?: boolean;
  initialData?: {
    files: AssetRow[];
    pagination: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };
}

export function AssetsTableClient({
  title,
  description,
  scope = "all",
  departments: _departments,
  folders,
  allowUpload = true,
  initialData,
}: AssetsTableClientProps) {
  void _departments;
  const router = useRouter();
  const searchParams = useSearchParams();
  const dispatch = useAppDispatch();
  const assetPagesByKey = useAppSelector(
    (state) => state.workspace.assetPagesByKey,
  );
  const viewMode = useAppSelector((state) => state.ui.assetsViewMode);

  const [files, setFiles] = useState<AssetRow[]>(initialData?.files ?? []);
  const [loading, setLoading] = useState(!initialData);
  const [page, setPage] = useState(initialData?.pagination.page ?? 1);
  const [totalPages, setTotalPages] = useState(
    initialData?.pagination.totalPages ?? 1,
  );
  const [totalCount, setTotalCount] = useState(
    initialData?.pagination.total ?? 0,
  );

  const [search, setSearch] = useState("");
  const [extensionFilter, setExtensionFilter] = useState("all");
  const departmentFilter = "all";
  const [sortBy, setSortBy] = useState<"updatedAt" | "name" | "sizeBytes" | "createdAt">("updatedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>({
    type: true,
    size: true,
    folder: true,
    owner: true,
    uploaded: true,
    modified: true,
  });

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(
    searchParams.get("upload") === "1",
  );

  // Action modals
  const [renameTarget, setRenameTarget] = useState<AssetRow | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [metaDesc, setMetaDesc] = useState("");
  const [metaTags, setMetaTags] = useState("");
  const [moveTargetIds, setMoveTargetIds] = useState<string[] | null>(null);
  const [copyTargetIds, setCopyTargetIds] = useState<string[] | null>(null);
  const [destFolderId, setDestFolderId] = useState<string>("root");
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams({
      scope,
      page: String(page),
      pageSize: "15",
      sortBy,
      sortDir,
    });
    if (search.trim()) params.set("search", search.trim());
    if (extensionFilter !== "all") params.set("extension", extensionFilter);
    if (departmentFilter !== "all") params.set("departmentId", departmentFilter);
    return params.toString();
  }, [scope, page, sortBy, sortDir, search, extensionFilter, departmentFilter]);

  const fetchFiles = useCallback(
    async (force = false) => {
      const qs = buildQueryString();
      const cacheEntry = assetPagesByKey[qs];
      if (
        !force &&
        cacheEntry &&
        Date.now() - cacheEntry.cachedAt < WORKSPACE_CACHE_TTL_MS
      ) {
        setFiles(cacheEntry.data.files);
        setTotalPages(cacheEntry.data.pagination.totalPages);
        setTotalCount(cacheEntry.data.pagination.total);
        setSelectedIds(new Set());
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const res = await dispatch(
          fetchAssetsPage({ key: qs, queryString: qs }),
        ).unwrap();
        setFiles(res.data.files ?? []);
        setTotalPages(res.data.pagination?.totalPages ?? 1);
        setTotalCount(res.data.pagination?.total ?? 0);
        setSelectedIds(new Set());
      } finally {
        setLoading(false);
      }
    },
    [assetPagesByKey, buildQueryString, dispatch],
  );

  const hydratedInitialRef = useRef(false);
  useEffect(() => {
    if (!hydratedInitialRef.current && initialData) {
      hydratedInitialRef.current = true;
      const qs = new URLSearchParams({
        scope,
        page: String(initialData.pagination.page),
        pageSize: String(initialData.pagination.pageSize),
        sortBy: "updatedAt",
        sortDir: "desc",
      }).toString();
      dispatch(hydrateAssetPage({ key: qs, data: initialData }));
      return;
    }
    const t = window.setTimeout(() => {
      void fetchFiles(false);
    }, 150);
    return () => window.clearTimeout(t);
  }, [dispatch, fetchFiles, initialData, scope]);

  const allSelected =
    files.length > 0 && files.every((f) => selectedIds.has(f.id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(files.map((f) => f.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  async function toggleFavorite(file: AssetRow) {
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceType: "FILE", fileId: file.id }),
    });
    if (res.ok) {
      dispatch(toggleAssetFavoriteInCache(file.id));
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id ? { ...f, isFavorite: !f.isFavorite } : f,
        ),
      );
    }
  }

  async function handleSaveRenameAndMeta() {
    if (!renameTarget) return;
    setBusyAction(true);
    try {
      const tags = metaTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await fetch(`/api/files/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: renameValue.trim(),
          description: metaDesc.trim() || null,
          tags,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update file.");
      toast.success("File updated");
      setRenameTarget(null);
      dispatch(invalidateAssets());
      await fetchFiles(true);
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBulkMoveOrCopy(mode: "move" | "copy") {
    const ids = mode === "move" ? moveTargetIds : copyTargetIds;
    if (!ids || ids.length === 0) return;
    setBusyAction(true);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          fileIds: ids,
          targetFolderId: destFolderId === "root" ? null : destFolderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${mode} files.`);
      toast.success(
        mode === "move"
          ? `Moved ${ids.length} file(s)`
          : `Copied ${ids.length} file(s)`,
      );
      setMoveTargetIds(null);
      setCopyTargetIds(null);
      dispatch(invalidateAssets());
      await fetchFiles(true);
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setBusyAction(false);
    }
  }

  const toggleSort = (col: "name" | "sizeBytes" | "createdAt" | "updatedAt") => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  const selectedList = useMemo(() => [...selectedIds], [selectedIds]);

  const [bulkDownloading, setBulkDownloading] = useState(false);

  async function handleBulkDownloadZip() {
    if (selectedList.length === 0) return;
    setBulkDownloading(true);
    try {
      const res = await fetch("/api/files/bulk-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds: selectedList }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Bulk ZIP download failed.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `assets-${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${selectedList.length} file(s) as ZIP`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download ZIP.");
    } finally {
      setBulkDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={title}
        description={description}
        badge={
          <Chip variant="caption" color="soft">
            {totalCount.toLocaleString("en-US")} assets
          </Chip>
        }
        actions={
          allowUpload ? (
            <Button
              leadingIcon={RiUploadCloud2Line}
              onClick={() => setUploadOpen(true)}
            >
              Upload assets
            </Button>
          ) : undefined
        }
      />

      {/* Filter & View Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchField
            aria-label="Search assets"
            placeholder="Search files, extensions, tags..."
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            className="w-full sm:w-72"
          />

          <Select
            aria-label="Filter by file type"
            selectedKey={extensionFilter}
            onSelectionChange={(k) => {
              if (k) {
                setExtensionFilter(String(k));
                setPage(1);
              }
            }}
          >
            <SelectItem id="all" textValue="All file types">All file types</SelectItem>
            {DEFAULT_ALLOWED_EXTENSIONS.map((ext) => (
              <SelectItem key={ext} id={ext} textValue={ext.toUpperCase()}>
                .{ext.toUpperCase()}
              </SelectItem>
            ))}
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <Dropdown>
            <DropdownTrigger
              aria-label="Toggle columns"
              className="flex h-9 items-center gap-1.5 rounded-2lg border border-border-button-default bg-background-primary-default px-3 text-body-2-medium text-text-primary hover:bg-background-primary-hover"
            >
              <RiLayoutColumnLine className="size-4" aria-hidden />
              <span className="hidden sm:inline">Columns</span>
            </DropdownTrigger>
            <DropdownPopover
              aria-label="Column visibility"
              placement="bottom end"
              variant="compact"
              className="w-48"
            >
              {Object.entries({
                type: "File type",
                size: "File size",
                folder: "Folder",
                owner: "Uploaded by",
                uploaded: "Date uploaded",
                modified: "Last modified",
              }).map(([key, label]) => (
                <DropdownItem
                  key={key}
                  selected={visibleCols[key]}
                  onSelect={() =>
                    setVisibleCols((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                >
                  <span>{label}</span>
                </DropdownItem>
              ))}
            </DropdownPopover>
          </Dropdown>

          <SegmentedControl
            aria-label="View mode"
            selectedKeys={[viewMode]}
            onSelectionChange={(keys) => {
              const next = [...(keys as Set<string>)][0] as "list" | "grid";
              if (next) dispatch(setAssetsViewMode(next));
            }}
          >
            <SegmentedControlItem id="list" aria-label="List table view">
              <RiListCheck className="size-4" aria-hidden />
            </SegmentedControlItem>
            <SegmentedControlItem id="grid" aria-label="Grid card view">
              <RiGridLine className="size-4" aria-hidden />
            </SegmentedControlItem>
          </SegmentedControl>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedList.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default px-4 py-2.5">
          <span className="text-body-medium text-text-primary">
            {selectedList.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiDownload2Line}
              disabled={bulkDownloading}
              onClick={() => void handleBulkDownloadZip()}
            >
              {bulkDownloading ? "Zipping..." : "Download ZIP"}
            </Button>
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiFolderTransferLine}
              onClick={() => {
                setDestFolderId("root");
                setMoveTargetIds(selectedList);
              }}
            >
              Move
            </Button>
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiFileCopyLine}
              onClick={() => {
                setDestFolderId("root");
                setCopyTargetIds(selectedList);
              }}
            >
              Copy
            </Button>
            <Button
              variant="danger"
              size="small"
              leadingIcon={RiDeleteBinLine}
              onClick={() => setDeleteTargetIds(selectedList)}
            >
              Delete
            </Button>
          </div>
        </div>
      )}

      {/* Content */}
      {!loading && files.length === 0 ? (
        <EmptyState
          title="No assets found"
          description="Try adjusting your filters or upload new digital assets into the repository."
          action={
            allowUpload ? (
              <Button
                leadingIcon={RiUploadCloud2Line}
                onClick={() => setUploadOpen(true)}
              >
                Upload assets
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {loading
            ? Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-44 rounded-3xl" />
              ))
            : files.map((file) => (
                <article
                  key={file.id}
                  className="flex flex-col justify-between gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 transition-colors hover:border-border-button-hover"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Checkbox
                      aria-label={`Select ${file.name}`}
                      isSelected={selectedIds.has(file.id)}
                      onChange={(c) => toggleSelectOne(file.id, c)}
                    />
                    <button
                      type="button"
                      aria-label={file.isFavorite ? "Remove favorite" : "Favorite"}
                      onClick={() => toggleFavorite(file)}
                      className="cursor-pointer text-foreground-icon-tertiary hover:text-foreground-icon-primary"
                    >
                      {file.isFavorite ? (
                        <RiStarFill className="size-4 text-status-yellow-text" aria-hidden />
                      ) : (
                        <RiStarLine className="size-4" aria-hidden />
                      )}
                    </button>
                  </div>

                  <Link
                    href={`/dashboard/files/${file.id}`}
                    className="flex items-center gap-3"
                  >
                    <FileTypeIcon
                      extension={file.extension}
                      mimeType={file.mimeType}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-body-medium text-text-primary hover:text-accent-600">
                        {file.name}
                      </p>
                      <p className="truncate text-caption-1-regular text-text-tertiary">
                        {formatBytes(file.sizeBytes)} · v{file.currentVersionNumber}
                      </p>
                    </div>
                  </Link>

                  <div className="flex items-center justify-between border-t border-separator-border pt-2.5 text-caption-1-regular text-text-secondary">
                    <span className="truncate">{file.folderName}</span>
                    <span className="truncate text-text-tertiary">
                      {file.ownerName}
                    </span>
                  </div>
                </article>
              ))}
        </div>
      ) : (
        <section className="flex flex-col rounded-2xl border border-border-table bg-background-primary-default pt-1">
          <Table aria-label="Assets table" selectionMode="none" className="min-w-[960px]">
            <TableHeader>
              <TableColumn id="name" isRowHeader className="min-w-[260px]">
                <div className="flex items-center gap-2.5">
                  <Checkbox
                    slot={null}
                    aria-label="Select all files on page"
                    isDisabled={loading || files.length === 0}
                    isSelected={allSelected}
                    onChange={toggleSelectAll}
                  />
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="cursor-pointer font-medium hover:text-text-primary"
                  >
                    File name
                  </button>
                </div>
              </TableColumn>
              {visibleCols.type && <TableColumn id="type">Type</TableColumn>}
              {visibleCols.size && (
                <TableColumn id="size">
                  <button
                    type="button"
                    onClick={() => toggleSort("sizeBytes")}
                    className="cursor-pointer font-medium hover:text-text-primary"
                  >
                    Size
                  </button>
                </TableColumn>
              )}
              {visibleCols.folder && <TableColumn id="folder">Folder</TableColumn>}
              {visibleCols.owner && <TableColumn id="owner">Uploaded by</TableColumn>}
              {visibleCols.uploaded && (
                <TableColumn id="uploaded">
                  <button
                    type="button"
                    onClick={() => toggleSort("createdAt")}
                    className="cursor-pointer font-medium hover:text-text-primary"
                  >
                    Date uploaded
                  </button>
                </TableColumn>
              )}
              {visibleCols.modified && (
                <TableColumn id="modified">
                  <button
                    type="button"
                    onClick={() => toggleSort("updatedAt")}
                    className="cursor-pointer font-medium hover:text-text-primary"
                  >
                    Last modified
                  </button>
                </TableColumn>
              )}
              <TableColumn id="actions" className="text-end">
                Actions
              </TableColumn>
            </TableHeader>

            <TableBody>
              {loading
                ? Array.from({ length: 6 }).map((_, idx) => (
                    <TableRow key={`sk-${idx}`} id={`sk-${idx}`}>
                      <TableCell>
                        <Skeleton shape="text" className="h-4 w-48" />
                      </TableCell>
                      {visibleCols.type && (
                        <TableCell>
                          <Skeleton shape="text" className="h-4 w-10" />
                        </TableCell>
                      )}
                      {visibleCols.size && (
                        <TableCell>
                          <Skeleton shape="text" className="h-4 w-14" />
                        </TableCell>
                      )}
                      {visibleCols.folder && (
                        <TableCell>
                          <Skeleton shape="text" className="h-4 w-24" />
                        </TableCell>
                      )}
                      {visibleCols.owner && (
                        <TableCell>
                          <Skeleton shape="text" className="h-4 w-24" />
                        </TableCell>
                      )}
                      {visibleCols.uploaded && (
                        <TableCell>
                          <Skeleton shape="text" className="h-4 w-20" />
                        </TableCell>
                      )}
                      {visibleCols.modified && (
                        <TableCell>
                          <Skeleton shape="text" className="h-4 w-20" />
                        </TableCell>
                      )}
                      <TableCell>
                        <Skeleton shape="text" className="ms-auto h-4 w-16" />
                      </TableCell>
                    </TableRow>
                  ))
                : files.map((file) => (
                    <TableRow key={file.id} id={file.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Checkbox
                            slot={null}
                            aria-label={`Select ${file.name}`}
                            isSelected={selectedIds.has(file.id)}
                            onChange={(c) => toggleSelectOne(file.id, c)}
                          />
                          <Link
                            href={`/dashboard/files/${file.id}`}
                            className="flex min-w-0 items-center gap-2.5 text-text-primary hover:text-accent-600"
                          >
                            <FileTypeIcon
                              extension={file.extension}
                              mimeType={file.mimeType}
                              size="sm"
                            />
                            <span className="max-w-[220px] truncate">
                              {file.name}
                            </span>
                          </Link>
                        </div>
                      </TableCell>
                      {visibleCols.type && (
                        <TableCell>
                          <Chip variant="caption" color="soft">
                            {file.extension.toUpperCase()}
                          </Chip>
                        </TableCell>
                      )}
                      {visibleCols.size && (
                        <TableCell className="tabular-nums text-text-secondary">
                          {formatBytes(file.sizeBytes)}
                        </TableCell>
                      )}
                      {visibleCols.folder && (
                        <TableCell className="max-w-[160px] truncate text-text-secondary">
                          {file.folderId ? (
                            <Link
                              href={`/dashboard/folders/${file.folderId}`}
                              className="hover:text-accent-600 hover:underline"
                            >
                              {file.folderName}
                            </Link>
                          ) : (
                            file.folderName
                          )}
                        </TableCell>
                      )}
                      {visibleCols.owner && (
                        <TableCell className="text-text-secondary">
                          {file.ownerName}
                        </TableCell>
                      )}
                      {visibleCols.uploaded && (
                        <TableCell className="text-text-secondary">
                          {formatDate(file.createdAt)}
                        </TableCell>
                      )}
                      {visibleCols.modified && (
                        <TableCell className="text-text-secondary">
                          {formatDate(file.updatedAt)}
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="secondary"
                            size="xs"
                            iconOnly
                            leadingIcon={RiEyeLine}
                            aria-label={`Preview ${file.name}`}
                            onClick={() =>
                              router.push(`/dashboard/files/${file.id}`)
                            }
                          />
                          {file.allowedActions.includes("DOWNLOAD") && (
                            <a
                              href={`/api/files/${file.id}/content`}
                              aria-label={`Download ${file.name}`}
                              className="inline-flex size-6 items-center justify-center rounded-sm border border-border-button-default bg-background-primary-default text-foreground-icon-secondary hover:bg-background-primary-hover hover:text-foreground-icon-primary"
                            >
                              <RiDownload2Line className="size-3.5" aria-hidden />
                            </a>
                          )}
                          <Dropdown>
                            <DropdownTrigger
                              aria-label={`More actions for ${file.name}`}
                              className="flex size-6 items-center justify-center rounded-sm text-foreground-icon-secondary hover:bg-background-secondary-hover"
                            >
                              <RiMore2Fill className="size-3.5" aria-hidden />
                            </DropdownTrigger>
                            <DropdownPopover
                              aria-label="File actions"
                              placement="bottom end"
                              variant="compact"
                              className="w-48"
                            >
                              <DropdownItem
                                onSelect={() =>
                                  router.push(`/dashboard/files/${file.id}`)
                                }
                              >
                                <RiEyeLine className="size-4" aria-hidden />
                                <span>Preview &amp; details</span>
                              </DropdownItem>
                              <DropdownItem onSelect={() => toggleFavorite(file)}>
                                {file.isFavorite ? (
                                  <RiStarFill className="size-4 text-status-yellow-text" aria-hidden />
                                ) : (
                                  <RiStarLine className="size-4" aria-hidden />
                                )}
                                <span>
                                  {file.isFavorite
                                    ? "Remove favorite"
                                    : "Add to favorites"}
                                </span>
                              </DropdownItem>
                              {(file.allowedActions.includes("RENAME") ||
                                file.allowedActions.includes("EDIT")) && (
                                <DropdownItem
                                  onSelect={() => {
                                    setRenameTarget(file);
                                    setRenameValue(file.name);
                                    setMetaDesc("");
                                    setMetaTags(
                                      file.tags.map((t) => t.name).join(", "),
                                    );
                                  }}
                                >
                                  <RiEditLine className="size-4" aria-hidden />
                                  <span>Rename &amp; metadata</span>
                                </DropdownItem>
                              )}
                              {file.allowedActions.includes("MOVE") && (
                                <DropdownItem
                                  onSelect={() => {
                                    setDestFolderId(file.folderId ?? "root");
                                    setMoveTargetIds([file.id]);
                                  }}
                                >
                                  <RiFolderTransferLine className="size-4" aria-hidden />
                                  <span>Move to folder</span>
                                </DropdownItem>
                              )}
                              {file.allowedActions.includes("COPY") && (
                                <DropdownItem
                                  onSelect={() => {
                                    setDestFolderId(file.folderId ?? "root");
                                    setCopyTargetIds([file.id]);
                                  }}
                                >
                                  <RiFileCopyLine className="size-4" aria-hidden />
                                  <span>Duplicate / Copy</span>
                                </DropdownItem>
                              )}
                              {file.allowedActions.includes("DELETE") && (
                                <>
                                  <DropdownDivider />
                                  <DropdownItem
                                    onSelect={() => setDeleteTargetIds([file.id])}
                                  >
                                    <RiDeleteBinLine
                                      className="size-4 text-text-error-primary"
                                      aria-hidden
                                    />
                                    <span className="text-text-error-primary">
                                      Move to Trash
                                    </span>
                                  </DropdownItem>
                                </>
                              )}
                            </DropdownPopover>
                          </Dropdown>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
        </section>
      )}

      {totalPages > 1 && (
        <div className="flex justify-center">
          <Pagination
            page={page}
            totalPages={totalPages}
            onChange={setPage}
          />
        </div>
      )}

      {/* Rename & Metadata Modal */}
      <Modal
        isOpen={Boolean(renameTarget)}
        onOpenChange={(o) => !o && setRenameTarget(null)}
        size="md"
      >
        {({ close }) => (
          <>
            <ModalHeader title="Edit file & metadata" />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Input
                  label="File name"
                  value={renameValue}
                  onChange={setRenameValue}
                  isRequired
                />
                <Textarea
                  label="Description"
                  value={metaDesc}
                  onChange={setMetaDesc}
                  placeholder="Optional governance description..."
                />
                <Input
                  label="Tags (comma-separated)"
                  value={metaTags}
                  onChange={setMetaTags}
                  placeholder="finance, fy26, confidential"
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button disabled={busyAction} onClick={handleSaveRenameAndMeta}>
                Save changes
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Move / Copy Modal */}
      <Modal
        isOpen={Boolean(moveTargetIds || copyTargetIds)}
        onOpenChange={(o) => {
          if (!o) {
            setMoveTargetIds(null);
            setCopyTargetIds(null);
          }
        }}
        size="sm"
      >
        {({ close }) => (
          <>
            <ModalHeader
              title={moveTargetIds ? "Move files" : "Copy files"}
              description="Choose destination folder"
            />
            <ModalBody>
              <Select
                label="Destination folder"
                selectedKey={destFolderId}
                onSelectionChange={(k) => k && setDestFolderId(String(k))}
                triggerClassName="w-full"
              >
                <SelectItem id="root" textValue="Root Workspace">
                  Root Workspace
                </SelectItem>
                {folders.map((f) => (
                  <SelectItem key={f.id} id={f.id} textValue={f.name}>
                    {f.name}
                  </SelectItem>
                ))}
              </Select>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button
                disabled={busyAction}
                onClick={() =>
                  handleBulkMoveOrCopy(moveTargetIds ? "move" : "copy")
                }
              >
                {moveTargetIds ? "Move" : "Copy"}
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <AlertDialog
        isOpen={Boolean(deleteTargetIds)}
        onOpenChange={(o) => !o && setDeleteTargetIds(null)}
        title="Move selected files to Trash?"
        description={`${deleteTargetIds?.length ?? 0} file(s) will be moved to Trash and retained for 30 days before permanent purge.`}
        confirmLabel="Move to Trash"
        onConfirm={async () => {
          if (!deleteTargetIds) return;
          const res = await fetch("/api/files", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "delete", fileIds: deleteTargetIds }),
          });
          if (!res.ok) {
            const d = await res.json();
            toast.error("Delete failed", { description: d.error });
            throw new Error(d.error);
          }
          toast.success("Moved to Trash");
          dispatch(invalidateAssets());
          await fetchFiles(true);
        }}
      />

      {/* Upload Modal */}
      <FileUploadModal
        isOpen={uploadOpen}
        onOpenChange={setUploadOpen}
        folderOptions={folders}
        onUploaded={() => {
          dispatch(invalidateAssets());
          return fetchFiles(true);
        }}
      />
    </div>
  );
}
