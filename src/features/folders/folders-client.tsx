"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  RiDeleteBinLine,
  RiEditLine,
  RiFileCopyLine,
  RiFolderAddLine,
  RiFolderLine,
  RiFolderTransferLine,
  RiGridLine,
  RiListCheck,
  RiMore2Fill,
  RiStarFill,
  RiStarLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import {
  Breadcrumb,
  BreadcrumbItem,
} from "@/components/base/breadcrumb/breadcrumb";
import { Button } from "@/components/base/buttons/button";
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
import { SearchField } from "@/components/base/search-field/search-field";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { TreeView, TreeViewItem } from "@/components/base/tree-view/tree-view";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { FileUploadModal } from "@/components/shared/file-upload-modal";
import { FOLDER_TOKEN_COLORS } from "@/config/constants";
import type { FolderSummary } from "@/lib/services/folder-service";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setFoldersViewMode } from "@/store/slices/ui-slice";
import {
  fetchFolderDetail,
  fetchFolderTree,
  hydrateTreeFolders,
  invalidateFolders,
  WORKSPACE_CACHE_TTL_MS,
} from "@/store/slices/workspace-slice";
import { cx } from "@/utils/cx";
import { formatBytes, formatDate } from "@/utils/format";

interface DepartmentOption {
  id: string;
  name: string;
}

interface FolderFileItem {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  currentVersionNumber: number;
  ownerName: string;
  isFavorite: boolean;
  updatedAt: string;
}

interface FolderDetailResponse {
  folder: {
    id: string;
    name: string;
    description: string | null;
    color: string;
    departmentId: string | null;
    departmentName: string | null;
    allowedActions: string[];
    isFavorite: boolean;
  };
  breadcrumbs: { id: string; name: string }[];
  subfolders: FolderSummary[];
  files: FolderFileItem[];
}

function getColorTokens(colorKey: string) {
  return (
    FOLDER_TOKEN_COLORS.find((c) => c.key === colorKey) ??
    FOLDER_TOKEN_COLORS[0]
  );
}

export function FoldersClient({
  currentFolderId = null,
  departments,
  initialTreeFolders,
}: {
  currentFolderId?: string | null;
  departments: DepartmentOption[];
  initialTreeFolders?: FolderSummary[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dispatch = useAppDispatch();
  const reduxTreeFolders = useAppSelector(
    (state) => state.workspace.treeFolders,
  );
  const reduxTreeCachedAt = useAppSelector(
    (state) => state.workspace.treeCachedAt,
  );
  const reduxFolderDetailsById = useAppSelector(
    (state) => state.workspace.folderDetailsById,
  );
  const viewMode = useAppSelector((state) => state.ui.foldersViewMode);

  const hasInitialRoot = !currentFolderId && initialTreeFolders !== undefined;
  const cachedDetail = currentFolderId
    ? reduxFolderDetailsById[currentFolderId]?.data
    : undefined;

  const [loading, setLoading] = useState(
    !(hasInitialRoot || reduxTreeFolders || cachedDetail),
  );
  const [treeFolders, setTreeFolders] = useState<FolderSummary[]>(
    initialTreeFolders ?? reduxTreeFolders ?? [],
  );
  const [folders, setFolders] = useState<FolderSummary[]>(
    hasInitialRoot
      ? (initialTreeFolders ?? []).filter((f) => f.parentId === null)
      : currentFolderId && cachedDetail
        ? cachedDetail.subfolders
        : !currentFolderId && reduxTreeFolders
          ? reduxTreeFolders.filter((f) => f.parentId === null)
          : [],
  );
  const [currentFolder, setCurrentFolder] =
    useState<FolderDetailResponse["folder"] | null>(cachedDetail?.folder ?? null);
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; name: string }[]>(
    cachedDetail?.breadcrumbs ?? [],
  );
  const [files, setFiles] = useState<FolderFileItem[]>(
    cachedDetail?.files ?? [],
  );

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "updatedAt" | "size">("name");

  // Modals
  const [createOpen, setCreateOpen] = useState(
    searchParams.get("create") === "1",
  );
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<FolderSummary | null>(null);
  const [moveTarget, setMoveTarget] = useState<FolderSummary | null>(null);
  const [copyTarget, setCopyTarget] = useState<FolderSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FolderSummary | null>(null);

  // Form states
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formColor, setFormColor] = useState("blue");
  const [formDeptId, setFormDeptId] = useState<string>("");
  const [formQuotaMb, setFormQuotaMb] = useState("");
  const [createParentId, setCreateParentId] = useState<string>(
    currentFolderId ?? "root",
  );
  const [moveDestId, setMoveDestId] = useState<string>("root");
  const [submitting, setSubmitting] = useState(false);

  const treePathOptions = useMemo(() => {
    const byId = new Map(treeFolders.map((f) => [f.id, f]));
    const getPath = (id: string, depth = 0): string => {
      const f = byId.get(id);
      if (!f) return "";
      if (!f.parentId || depth > 12 || !byId.has(f.parentId)) return f.name;
      return `${getPath(f.parentId, depth + 1)} / ${f.name}`;
    };
    return treeFolders
      .map((f) => ({ id: f.id, label: getPath(f.id), departmentId: f.departmentId }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [treeFolders]);

  const loadData = useCallback(
    async (force = false) => {
      const now = Date.now();
      const treeFresh =
        !force &&
        reduxTreeFolders !== null &&
        reduxTreeCachedAt !== null &&
        now - reduxTreeCachedAt < WORKSPACE_CACHE_TTL_MS;

      if (!currentFolderId && hasInitialRoot && !force && !reduxTreeFolders) {
        dispatch(hydrateTreeFolders(initialTreeFolders ?? []));
        setLoading(false);
        return;
      }

      if (!currentFolderId && treeFresh && reduxTreeFolders) {
        setTreeFolders(reduxTreeFolders);
        setFolders(reduxTreeFolders.filter((f) => f.parentId === null));
        setCurrentFolder(null);
        setBreadcrumbs([]);
        setFiles([]);
        setLoading(false);
        return;
      }

      const detailEntry = currentFolderId
        ? reduxFolderDetailsById[currentFolderId]
        : undefined;
      const detailFresh =
        !force &&
        detailEntry &&
        now - detailEntry.cachedAt < WORKSPACE_CACHE_TTL_MS;

      if (currentFolderId && treeFresh && detailFresh && reduxTreeFolders && detailEntry) {
        setTreeFolders(reduxTreeFolders);
        setCurrentFolder(detailEntry.data.folder);
        setBreadcrumbs(detailEntry.data.breadcrumbs);
        setFolders(detailEntry.data.subfolders);
        setFiles(detailEntry.data.files);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const treePromise = treeFresh
          ? Promise.resolve(reduxTreeFolders!)
          : dispatch(fetchFolderTree()).unwrap();

        if (currentFolderId) {
          const detailPromise = detailFresh && detailEntry
            ? Promise.resolve({ folderId: currentFolderId, data: detailEntry.data })
            : dispatch(fetchFolderDetail(currentFolderId)).unwrap();

          const [allTree, detailRes] = await Promise.all([
            treePromise,
            detailPromise,
          ]).catch(() => [null, null] as const);

          if (allTree) {
            setTreeFolders(allTree);
          }
          if (detailRes) {
            const dd = detailRes.data;
            setCurrentFolder(dd.folder);
            setBreadcrumbs(dd.breadcrumbs ?? []);
            setFolders(dd.subfolders ?? []);
            setFiles(dd.files ?? []);
          } else {
            toast.error("Unable to open folder");
            router.push("/dashboard/folders");
          }
        } else {
          const all = await treePromise;
          setTreeFolders(all);
          setFolders(all.filter((f) => f.parentId === null));
          setCurrentFolder(null);
          setBreadcrumbs([]);
          setFiles([]);
        }
      } finally {
        setLoading(false);
      }
    },
    [
      currentFolderId,
      dispatch,
      hasInitialRoot,
      initialTreeFolders,
      reduxFolderDetailsById,
      reduxTreeCachedAt,
      reduxTreeFolders,
      router,
    ],
  );

  const initialMountRef = useRef(true);
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      void loadData(false);
    }
  }, [loadData]);

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? folders.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            (f.description ?? "").toLowerCase().includes(q),
        )
      : [...folders];

    list.sort((a, b) => {
      if (sortBy === "updatedAt") {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
      if (sortBy === "size") {
        return b.totalStorageBytes - a.totalStorageBytes;
      }
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [folders, search, sortBy]);

  const treeChildrenMap = useMemo(() => {
    const map = new Map<string | null, FolderSummary[]>();
    for (const f of treeFolders) {
      const list = map.get(f.parentId) ?? [];
      list.push(f);
      map.set(f.parentId, list);
    }
    return map;
  }, [treeFolders]);

  const renderTreeNodes = (parentId: string | null) => {
    const nodes = treeChildrenMap.get(parentId) ?? [];
    return nodes.map((node) => (
      <TreeViewItem key={node.id} id={node.id} label={node.name}>
        {renderTreeNodes(node.id)}
      </TreeViewItem>
    ));
  };

  async function handleCreateFolder() {
    if (!formName.trim()) return;
    setSubmitting(true);
    try {
      const targetParentId = createParentId === "root" ? null : createParentId;
      const parentOption = treeFolders.find((f) => f.id === targetParentId);
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          description: formDesc.trim() || null,
          color: formColor,
          parentId: targetParentId,
          departmentId:
            parentOption?.departmentId ||
            currentFolder?.departmentId ||
            null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create folder.");
      toast.success("Folder created", { description: formName });
      setCreateOpen(false);
      setFormName("");
      setFormDesc("");
      setFormQuotaMb("");
      dispatch(invalidateFolders());
      await loadData(true);
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditFolder() {
    if (!editTarget || !formName.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/folders/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          description: formDesc.trim() || null,
          color: formColor,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update folder.");
      toast.success("Folder updated");
      setEditTarget(null);
      dispatch(invalidateFolders());
      await loadData(true);
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMoveFolder() {
    if (!moveTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/folders/${moveTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moveToParentId: moveDestId === "root" ? null : moveDestId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to move folder.");
      toast.success("Folder moved");
      setMoveTarget(null);
      dispatch(invalidateFolders());
      await loadData(true);
    } catch (err) {
      toast.error("Move blocked", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyFolder() {
    if (!copyTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/folders/${copyTarget.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim() || `${copyTarget.name} (Copy)`,
          targetParentId: currentFolderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to copy folder.");
      toast.success("Folder copied");
      setCopyTarget(null);
      dispatch(invalidateFolders());
      await loadData(true);
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFavorite(folder: FolderSummary) {
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceType: "FOLDER", folderId: folder.id }),
    });
    if (res.ok) {
      setFolders((prev) =>
        prev.map((f) =>
          f.id === folder.id ? { ...f, isFavorite: !f.isFavorite } : f,
        ),
      );
    }
  }

  const canCreateHere =
    !currentFolder || currentFolder.allowedActions.includes("CREATE");
  const canUploadHere =
    !currentFolder || currentFolder.allowedActions.includes("UPLOAD");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={currentFolder ? currentFolder.name : "Folders"}
        description={
          currentFolder?.description ||
          "Organize enterprise documents into unlimited nested folders with granular permissions."
        }
        actions={
          <>
            {canUploadHere && (
              <Button
                variant="secondary"
                leadingIcon={RiUploadCloud2Line}
                onClick={() => setUploadOpen(true)}
              >
                Upload files
              </Button>
            )}
            {canCreateHere && (
              <Button
                leadingIcon={RiFolderAddLine}
                onClick={() => {
                  setCreateParentId(currentFolderId ?? "root");
                  setFormName("");
                  setFormDesc("");
                  setFormColor("blue");
                  setFormDeptId(currentFolder?.departmentId ?? "");
                  setFormQuotaMb("");
                  setCreateOpen(true);
                }}
              >
                New folder
              </Button>
            )}
          </>
        }
      />

      {breadcrumbs.length > 0 && (
        <Breadcrumb>
          <BreadcrumbItem href="/dashboard/folders" icon={RiFolderLine}>
            All Folders
          </BreadcrumbItem>
          {breadcrumbs.map((b, idx) => (
            <BreadcrumbItem
              key={b.id}
              href={idx === breadcrumbs.length - 1 ? undefined : `/dashboard/folders/${b.id}`}
              current={idx === breadcrumbs.length - 1}
            >
              {b.name}
            </BreadcrumbItem>
          ))}
        </Breadcrumb>
      )}

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        {/* Folder Tree Sidebar */}
        <aside className="hidden flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 lg:flex">
          <div className="flex items-center justify-between">
            <h2 className="text-body-medium text-text-primary">Folder tree</h2>
            <Link
              href="/dashboard/folders"
              className="text-caption-1-medium text-accent-600 hover:underline"
            >
              Root
            </Link>
          </div>
          {treeFolders.length === 0 ? (
            <p className="py-4 text-caption-1-regular text-text-tertiary">
              No folders created yet.
            </p>
          ) : (
            <TreeView
              aria-label="Folder hierarchy"
              selectedKeys={currentFolderId ? [currentFolderId] : []}
              onSelectionChange={(keys) => {
                const selected = [...(keys as Set<string>)][0];
                if (selected) router.push(`/dashboard/folders/${selected}`);
              }}
            >
              {renderTreeNodes(null)}
            </TreeView>
          )}
        </aside>

        {/* Main Folder + File Area */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SearchField
              aria-label="Search folders"
              placeholder="Filter current view..."
              value={search}
              onChange={setSearch}
              className="w-full sm:w-72"
            />
            <div className="flex items-center gap-2">
              <Select
                aria-label="Sort folders"
                selectedKey={sortBy}
                onSelectionChange={(k) =>
                  k && setSortBy(k as "name" | "updatedAt" | "size")
                }
              >
                <SelectItem id="name" textValue="Name (A-Z)">Name (A-Z)</SelectItem>
                <SelectItem id="updatedAt" textValue="Last modified">Last modified</SelectItem>
                <SelectItem id="size" textValue="Storage size">Storage size</SelectItem>
              </Select>

              <SegmentedControl
                aria-label="View mode"
                selectedKeys={[viewMode]}
                onSelectionChange={(keys) => {
                  const next = [...(keys as Set<string>)][0] as "grid" | "list";
                  if (next) dispatch(setFoldersViewMode(next));
                }}
              >
                <SegmentedControlItem id="grid" aria-label="Grid view">
                  <RiGridLine className="size-4" aria-hidden />
                </SegmentedControlItem>
                <SegmentedControlItem id="list" aria-label="List view">
                  <RiListCheck className="size-4" aria-hidden />
                </SegmentedControlItem>
              </SegmentedControl>
            </div>
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-44 rounded-3xl" />
              <Skeleton className="h-44 rounded-3xl" />
              <Skeleton className="h-44 rounded-3xl" />
            </div>
          ) : filteredFolders.length === 0 && files.length === 0 ? (
            <EmptyState
              title="This folder is empty"
              description="Create a subfolder or upload digital assets to organize your workspace."
              action={
                canCreateHere ? (
                  <Button
                    leadingIcon={RiFolderAddLine}
                    onClick={() => setCreateOpen(true)}
                  >
                    Create folder
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {filteredFolders.length > 0 &&
                (viewMode === "grid" ? (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredFolders.map((folder) => {
                      const token = getColorTokens(folder.color);
                      return (
                        <article
                          key={folder.id}
                          className="group flex flex-col justify-between gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 transition-colors hover:border-border-button-hover"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/dashboard/folders/${folder.id}`}
                              className="flex min-w-0 items-center gap-3"
                            >
                              <span
                                className={cx(
                                  "flex size-10 shrink-0 items-center justify-center rounded-xl",
                                  token.softBgClass,
                                  token.textClass,
                                )}
                              >
                                <RiFolderLine className="size-5" aria-hidden />
                              </span>
                              <div className="min-w-0">
                                <h3 className="truncate text-body-medium text-text-primary group-hover:text-accent-600">
                                  {folder.name}
                                </h3>
                                <p className="truncate text-caption-1-regular text-text-tertiary">
                                  {folder.ownerName}
                                </p>
                              </div>
                            </Link>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={
                                  folder.isFavorite
                                    ? "Remove from favorites"
                                    : "Add to favorites"
                                }
                                onClick={() => handleToggleFavorite(folder)}
                                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
                              >
                                {folder.isFavorite ? (
                                  <RiStarFill className="size-4 text-status-yellow-text" aria-hidden />
                                ) : (
                                  <RiStarLine className="size-4" aria-hidden />
                                )}
                              </button>

                              <Dropdown>
                                <DropdownTrigger
                                  aria-label={`Actions for ${folder.name}`}
                                  className="flex size-7 items-center justify-center rounded-lg text-foreground-icon-secondary hover:bg-background-secondary-hover"
                                >
                                  <RiMore2Fill className="size-4" aria-hidden />
                                </DropdownTrigger>
                                <DropdownPopover
                                  aria-label="Folder actions"
                                  placement="bottom end"
                                  variant="compact"
                                  className="w-48"
                                >
                                  {folder.allowedActions.includes("CREATE") && (
                                    <DropdownItem
                                      onSelect={() => {
                                        setCreateParentId(folder.id);
                                        setFormName("");
                                        setFormDesc("");
                                        setCreateOpen(true);
                                      }}
                                    >
                                      <RiFolderAddLine className="size-4" aria-hidden />
                                      <span>Create subfolder</span>
                                    </DropdownItem>
                                  )}
                                  {folder.allowedActions.includes("RENAME") && (
                                    <DropdownItem
                                      onSelect={() => {
                                        setEditTarget(folder);
                                        setFormName(folder.name);
                                        setFormDesc(folder.description ?? "");
                                        setFormColor(folder.color);
                                      }}
                                    >
                                      <RiEditLine className="size-4" aria-hidden />
                                      <span>Rename / Edit</span>
                                    </DropdownItem>
                                  )}
                                  {folder.allowedActions.includes("MOVE") && (
                                    <DropdownItem
                                      onSelect={() => {
                                        setMoveTarget(folder);
                                        setMoveDestId(folder.parentId ?? "root");
                                      }}
                                    >
                                      <RiFolderTransferLine className="size-4" aria-hidden />
                                      <span>Move folder</span>
                                    </DropdownItem>
                                  )}
                                  {folder.allowedActions.includes("COPY") && (
                                    <DropdownItem
                                      onSelect={() => {
                                        setCopyTarget(folder);
                                        setFormName(`${folder.name} (Copy)`);
                                      }}
                                    >
                                      <RiFileCopyLine className="size-4" aria-hidden />
                                      <span>Copy folder</span>
                                    </DropdownItem>
                                  )}
                                  {folder.allowedActions.includes("DELETE") && (
                                    <>
                                      <DropdownDivider />
                                      <DropdownItem
                                        onSelect={() => setDeleteTarget(folder)}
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
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-caption-1-regular text-text-secondary">
                            <span>{folder.totalFiles} files</span>
                            <span>·</span>
                            <span>{folder.totalSubfolders} subfolders</span>
                            <span>·</span>
                            <span>{formatBytes(folder.totalStorageBytes)}</span>
                          </div>

                          <div className="flex items-center justify-between border-t border-separator-border pt-2.5">
                            <span className="text-caption-2-regular text-text-secondary">
                              {folder.ownerName}
                            </span>
                            <span className="text-caption-2-regular text-text-tertiary">
                              {formatDate(folder.updatedAt)}
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-3xl border border-border-button-default bg-background-primary-default">
                    <table className="bui-table">
                      <thead>
                        <tr>
                          <th>Folder name</th>
                          <th>Files</th>
                          <th>Subfolders</th>
                          <th>Storage</th>
                          <th>Created by</th>
                          <th>Modified</th>
                          <th className="text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredFolders.map((folder) => {
                          const token = getColorTokens(folder.color);
                          return (
                            <tr
                              key={folder.id}
                              className="hover:bg-background-secondary-default"
                            >
                              <td>
                                <Link
                                  href={`/dashboard/folders/${folder.id}`}
                                  className="flex items-center gap-2.5 font-medium text-text-primary hover:text-accent-600"
                                >
                                  <span
                                    className={cx(
                                      "flex size-7 items-center justify-center rounded-lg",
                                      token.softBgClass,
                                      token.textClass,
                                    )}
                                  >
                                    <RiFolderLine className="size-4" aria-hidden />
                                  </span>
                                  <span>{folder.name}</span>
                                </Link>
                              </td>
                              <td>{folder.totalFiles}</td>
                              <td>{folder.totalSubfolders}</td>
                              <td>{formatBytes(folder.totalStorageBytes)}</td>
                              <td>{folder.ownerName}</td>
                              <td>{formatDate(folder.updatedAt)}</td>
                              <td className="text-end">
                                <div className="inline-flex items-center gap-1">
                                  {folder.allowedActions.includes("CREATE") && (
                                    <Button
                                      variant="secondary"
                                      size="xs"
                                      iconOnly
                                      leadingIcon={RiFolderAddLine}
                                      aria-label={`Create subfolder inside ${folder.name}`}
                                      onClick={() => {
                                        setCreateParentId(folder.id);
                                        setFormName("");
                                        setFormDesc("");
                                        setCreateOpen(true);
                                      }}
                                    />
                                  )}
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    onClick={() =>
                                      router.push(`/dashboard/folders/${folder.id}`)
                                    }
                                  >
                                    Open
                                  </Button>
                                  {folder.allowedActions.includes("DELETE") && (
                                    <Button
                                      variant="danger"
                                      size="xs"
                                      iconOnly
                                      leadingIcon={RiDeleteBinLine}
                                      aria-label={`Delete ${folder.name}`}
                                      onClick={() => setDeleteTarget(folder)}
                                    />
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}

              {/* Files inside current folder */}
              {currentFolderId && files.length > 0 && (
                <section className="flex flex-col gap-3 pt-2">
                  <h2 className="text-headline-medium text-text-primary">
                    Files in this folder ({files.length})
                  </h2>
                  <div className="overflow-x-auto rounded-3xl border border-border-button-default bg-background-primary-default">
                    <table className="bui-table">
                      <thead>
                        <tr>
                          <th>File name</th>
                          <th>Type</th>
                          <th>Size</th>
                          <th>Version</th>
                          <th>Uploaded by</th>
                          <th>Updated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {files.map((file) => (
                          <tr
                            key={file.id}
                            className="hover:bg-background-secondary-default"
                          >
                            <td>
                              <Link
                                href={`/dashboard/files/${file.id}`}
                                className="flex items-center gap-2.5 text-text-primary hover:text-accent-600"
                              >
                                <FileTypeIcon
                                  extension={file.extension}
                                  mimeType={file.mimeType}
                                  size="sm"
                                />
                                <span className="truncate">{file.name}</span>
                              </Link>
                            </td>
                            <td className="uppercase">{file.extension}</td>
                            <td>{formatBytes(file.sizeBytes)}</td>
                            <td>v{file.currentVersionNumber}</td>
                            <td>{file.ownerName}</td>
                            <td>{formatDate(file.updatedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {/* Create Folder Modal */}
      <Modal
        isOpen={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setCreateParentId(currentFolderId ?? "root");
        }}
        size="md"
      >
        {({ close }) => (
          <>
            <ModalHeader
              title="Create folder"
              description={
                createParentId === "root"
                  ? "Create a top-level folder or choose a parent folder below."
                  : `Creating subfolder inside "${treePathOptions.find((f) => f.id === createParentId)?.label ?? currentFolder?.name ?? "selected folder"}"`
              }
            />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Select
                  label="Parent folder"
                  selectedKey={createParentId}
                  onSelectionChange={(k) => k && setCreateParentId(String(k))}
                  triggerClassName="w-full"
                >
                  <SelectItem id="root" textValue="Root Workspace (Top-level)">
                    Root Workspace (Top-level)
                  </SelectItem>
                  {treePathOptions.map((opt) => (
                    <SelectItem key={opt.id} id={opt.id} textValue={opt.label}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </Select>
                <Input
                  label="Folder name"
                  value={formName}
                  onChange={setFormName}
                  placeholder="e.g. Q4 Compliance Audits"
                  isRequired
                />
                <Textarea
                  label="Description"
                  value={formDesc}
                  onChange={setFormDesc}
                  placeholder="Purpose and governance notes..."
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-2-medium text-text-secondary">
                    Folder accent token
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {FOLDER_TOKEN_COLORS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setFormColor(c.key)}
                        className={cx(
                          "flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption-1-medium transition-colors",
                          formColor === c.key
                            ? "border-accent-500 bg-accent-500/15 text-text-primary ring-1 ring-accent-500/40"
                            : "border-border-button-default bg-background-primary-default text-text-secondary",
                        )}
                      >
                        <span className={cx("size-2.5 rounded-full", c.dotClass)} />
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button disabled={submitting || !formName.trim()} onClick={handleCreateFolder}>
                {submitting ? "Creating..." : "Create folder"}
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Edit / Rename Folder Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onOpenChange={(open) => !open && setEditTarget(null)}
        size="md"
      >
        {({ close }) => (
          <>
            <ModalHeader title="Edit folder" />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Input
                  label="Folder name"
                  value={formName}
                  onChange={setFormName}
                  isRequired
                />
                <Textarea
                  label="Description"
                  value={formDesc}
                  onChange={setFormDesc}
                />
                <div className="flex flex-wrap gap-2">
                  {FOLDER_TOKEN_COLORS.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setFormColor(c.key)}
                      className={cx(
                        "flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption-1-medium",
                        formColor === c.key
                          ? "border-accent-500 bg-accent-500/15 text-text-primary ring-1 ring-accent-500/40"
                          : "border-border-button-default bg-background-primary-default text-text-secondary",
                      )}
                    >
                      <span className={cx("size-2.5 rounded-full", c.dotClass)} />
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button disabled={submitting} onClick={handleEditFolder}>
                Save changes
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Move Folder Modal */}
      <Modal
        isOpen={Boolean(moveTarget)}
        onOpenChange={(open) => !open && setMoveTarget(null)}
        size="sm"
      >
        {({ close }) => (
          <>
            <ModalHeader
              title="Move folder"
              description={`Select a new destination for "${moveTarget?.name}"`}
            />
            <ModalBody>
              <Select
                label="Destination folder"
                selectedKey={moveDestId}
                onSelectionChange={(k) => k && setMoveDestId(String(k))}
                triggerClassName="w-full"
              >
                <SelectItem id="root" textValue="Root (Top level)">
                  Root (Top level)
                </SelectItem>
                {treeFolders
                  .filter((f) => f.id !== moveTarget?.id)
                  .map((f) => (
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
              <Button disabled={submitting} onClick={handleMoveFolder}>
                Move here
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Copy Folder Modal */}
      <Modal
        isOpen={Boolean(copyTarget)}
        onOpenChange={(open) => !open && setCopyTarget(null)}
        size="sm"
      >
        {({ close }) => (
          <>
            <ModalHeader title="Copy folder" />
            <ModalBody>
              <Input
                label="New folder name"
                value={formName}
                onChange={setFormName}
                isRequired
              />
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button disabled={submitting} onClick={handleCopyFolder}>
                Copy folder
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <AlertDialog
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Move folder to Trash?"
        description={`"${deleteTarget?.name}" and its nested files will be moved to Trash and retained for 30 days before permanent deletion.`}
        confirmLabel="Move to Trash"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const res = await fetch(`/api/folders/${deleteTarget.id}`, {
            method: "DELETE",
          });
          if (!res.ok) {
            const d = await res.json();
            toast.error("Cannot delete folder", { description: d.error });
            throw new Error(d.error);
          }
          toast.success("Moved to Trash");
          dispatch(invalidateFolders());
          await loadData(true);
        }}
      />

      {/* Upload Modal */}
      <FileUploadModal
        isOpen={uploadOpen}
        onOpenChange={setUploadOpen}
        folderId={currentFolderId}
        folderName={currentFolder?.name || "Root Workspace"}
        departmentId={currentFolder?.departmentId ?? null}
        folderOptions={treeFolders}
        onUploaded={() => {
          dispatch(invalidateFolders());
          return loadData(true);
        }}
      />
    </div>
  );
}
