"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  RiCheckLine,
  RiCloseLine,
  RiErrorWarningLine,
  RiRefreshLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Chip } from "@/components/base/badges/chip";
import { FileUpload } from "@/components/base/file-upload/file-upload";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { ProgressBar } from "@/components/base/progress/progress";
import { Select, SelectItem } from "@/components/base/select/select";
import { toast } from "@/components/base/toast/toast";
import { DEFAULT_ALLOWED_EXTENSIONS } from "@/config/constants";
import { formatBytes } from "@/utils/format";

type UploadStatus = "queued" | "uploading" | "done" | "error" | "cancelled";

interface QueueItem {
  id: string;
  file: File;
  relativePath: string;
  progress: number;
  status: UploadStatus;
  error?: string;
}

export interface UploadFolderOption {
  id: string;
  name: string;
  parentId?: string | null;
  departmentId?: string | null;
}

export interface FileUploadModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  folderId?: string | null;
  folderName?: string;
  departmentId?: string | null;
  folderOptions?: UploadFolderOption[];
  allowedExtensions?: readonly string[];
  maxBytes?: number;
  onUploaded?: () => void;
}

function buildFolderPathMap(items: UploadFolderOption[]) {
  const byId = new Map(items.map((f) => [f.id, f]));
  const cache = new Map<string, string>();

  const getPath = (id: string, depth = 0): string => {
    if (cache.has(id)) return cache.get(id)!;
    const item = byId.get(id);
    if (!item) return "";
    if (!item.parentId || depth > 12 || !byId.has(item.parentId)) {
      cache.set(id, item.name);
      return item.name;
    }
    const label = `${getPath(item.parentId, depth + 1)} / ${item.name}`;
    cache.set(id, label);
    return label;
  };

  return items
    .map((item) => ({
      ...item,
      displayPath: getPath(item.id),
    }))
    .sort((a, b) => a.displayPath.localeCompare(b.displayPath));
}

export function FileUploadModal({
  isOpen,
  onOpenChange,
  folderId = null,
  folderName = "Root Workspace",
  departmentId = null,
  folderOptions: initialFolderOptions = [],
  allowedExtensions = DEFAULT_ALLOWED_EXTENSIONS,
  maxBytes = 250 * 1024 * 1024,
  onUploaded,
}: FileUploadModalProps) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedFolderKey, setSelectedFolderKey] = useState<string>(
    folderId ?? "root",
  );
  const [fetchedFolders, setFetchedFolders] = useState<UploadFolderOption[]>(
    initialFolderOptions,
  );
  const [conflictStrategy, setConflictStrategy] = useState<
    "keep-both" | "skip" | "replace" | "new-version"
  >("keep-both");
  const [isRunning, setIsRunning] = useState(false);
  const xhrMapRef = useRef(new Map<string, XMLHttpRequest>());

  useEffect(() => {
    if (!isOpen) return;
    setSelectedFolderKey(folderId ?? "root");
    let active = true;
    fetch("/api/folders?tree=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.folders) return;
        setFetchedFolders(data.folders);
      })
      .catch(() => {
        // Fallback to initialFolderOptions
      });
    return () => {
      active = false;
    };
  }, [isOpen, folderId]);

  const resolvedFolders = useMemo(() => {
    const merged = fetchedFolders.length > 0 ? fetchedFolders : initialFolderOptions;
    return buildFolderPathMap(merged);
  }, [fetchedFolders, initialFolderOptions]);

  const selectedFolder = useMemo(
    () => resolvedFolders.find((f) => f.id === selectedFolderKey) ?? null,
    [resolvedFolders, selectedFolderKey],
  );

  const destinationLabel =
    selectedFolderKey === "root"
      ? "Root Workspace (No Folder)"
      : selectedFolder?.displayPath || folderName;

  const enqueueFiles = (files: File[]) => {
    const newItems: QueueItem[] = files.map((file) => {
      const rel =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        file.name;
      return {
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        relativePath: rel,
        progress: 0,
        status: "queued",
      };
    });
    setQueue((prev) => [...prev, ...newItems]);
  };

  const uploadSingleItem = (item: QueueItem): Promise<boolean> => {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhrMapRef.current.set(item.id, xhr);

      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: "uploading", error: undefined } : q,
        ),
      );

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q)),
        );
      };

      xhr.onload = () => {
        xhrMapRef.current.delete(item.id);
        if (xhr.status >= 200 && xhr.status < 300) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: "done", progress: 100 } : q,
            ),
          );
          resolve(true);
        } else {
          let errMsg = "Upload failed.";
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (parsed.error) errMsg = parsed.error;
          } catch {
            // Keep generic error
          }
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: "error", error: errMsg } : q,
            ),
          );
          resolve(false);
        }
      };

      xhr.onerror = () => {
        xhrMapRef.current.delete(item.id);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "error", error: "Network error during upload." }
              : q,
          ),
        );
        resolve(false);
      };

      xhr.onabort = () => {
        xhrMapRef.current.delete(item.id);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: "cancelled" } : q,
          ),
        );
        resolve(false);
      };

      const fd = new FormData();
      fd.append("file", item.file);
      const targetFolderId = selectedFolderKey === "root" ? null : selectedFolderKey;
      const targetDeptId =
        selectedFolder?.departmentId ?? (targetFolderId ? null : departmentId);
      if (targetFolderId) fd.append("folderId", targetFolderId);
      if (targetDeptId) fd.append("departmentId", targetDeptId);
      fd.append("conflictStrategy", conflictStrategy);
      if (item.relativePath.includes("/")) {
        fd.append("relativePath", item.relativePath);
      }

      xhr.open("POST", "/api/files/upload");
      xhr.send(fd);
    });
  };

  const handleStartUpload = async () => {
    const pending = queue.filter(
      (q) => q.status === "queued" || q.status === "error" || q.status === "cancelled",
    );
    if (pending.length === 0) return;

    setIsRunning(true);
    let successCount = 0;
    for (const item of pending) {
      const ok = await uploadSingleItem(item);
      if (ok) successCount += 1;
    }
    setIsRunning(false);

    if (successCount > 0) {
      toast.success("Upload completed", {
        description: `${successCount} file${successCount > 1 ? "s" : ""} saved to ${destinationLabel}.`,
      });
      onUploaded?.();
      if (successCount === pending.length) {
        setQueue([]);
        onOpenChange(false);
      }
    } else {
      toast.error("Upload failed", {
        description: "Check item errors in the upload queue and retry.",
      });
    }
  };

  const cancelItem = (id: string) => {
    const xhr = xhrMapRef.current.get(id);
    if (xhr) {
      xhr.abort();
    } else {
      setQueue((prev) => prev.filter((q) => q.id !== id));
    }
  };

  const retryItem = async (item: QueueItem) => {
    setIsRunning(true);
    const ok = await uploadSingleItem(item);
    setIsRunning(false);
    if (ok) {
      toast.success("File uploaded", { description: item.file.name });
      onUploaded?.();
    }
  };

  const pendingCount = queue.filter(
    (q) => q.status === "queued" || q.status === "error" || q.status === "cancelled",
  ).length;

  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="lg">
      {({ close }) => (
        <>
          <ModalHeader
            title="Upload assets"
            description={`Destination: ${destinationLabel}`}
          />
          <ModalBody>
            <div className="flex flex-col gap-4">
              <Select
                label="Select destination folder"
                selectedKey={selectedFolderKey}
                onSelectionChange={(key) => {
                  if (key) setSelectedFolderKey(String(key));
                }}
                triggerClassName="w-full"
              >
                <SelectItem id="root" textValue="Root Workspace (No Folder)">
                  Root Workspace (No Folder)
                </SelectItem>
                {resolvedFolders.map((f) => (
                  <SelectItem key={f.id} id={f.id} textValue={f.displayPath}>
                    {f.displayPath}
                  </SelectItem>
                ))}
              </Select>

              <FileUpload
                multiple
                allowedExtensions={allowedExtensions}
                maxBytes={maxBytes}
                onFilesSelect={enqueueFiles}
              />

              <Select
                label="If a file with the same name exists"
                selectedKey={conflictStrategy}
                onSelectionChange={(key) => {
                  if (key) {
                    setConflictStrategy(
                      key as "keep-both" | "skip" | "replace" | "new-version",
                    );
                  }
                }}
                triggerClassName="w-full"
              >
                <SelectItem id="keep-both" textValue="Keep both (rename)">
                  Keep both (auto-rename)
                </SelectItem>
                <SelectItem id="new-version" textValue="Upload as new version">
                  Upload as new version
                </SelectItem>
                <SelectItem id="replace" textValue="Replace existing file">
                  Replace existing file
                </SelectItem>
                <SelectItem id="skip" textValue="Skip duplicate">
                  Skip duplicate
                </SelectItem>
              </Select>

              {queue.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-body-2-medium text-text-secondary">
                      Upload queue ({queue.length})
                    </span>
                    {!isRunning && (
                      <button
                        type="button"
                        onClick={() => setQueue([])}
                        className="cursor-pointer text-caption-1-medium text-text-tertiary hover:text-text-primary"
                      >
                        Clear list
                      </button>
                    )}
                  </div>
                  <div className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1">
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col gap-2 rounded-xl border border-border-button-default bg-background-secondary-default p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-body-2-medium text-text-primary">
                              {item.relativePath}
                            </p>
                            <p className="text-caption-1-regular text-text-tertiary">
                              {formatBytes(item.file.size)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {item.status === "done" && (
                              <Chip variant="caption" color="lime">
                                <RiCheckLine className="me-1 size-3.5" aria-hidden />
                                Uploaded
                              </Chip>
                            )}
                            {item.status === "error" && (
                              <>
                                <Chip variant="caption" color="rose">
                                  <RiErrorWarningLine className="me-1 size-3.5" aria-hidden />
                                  Failed
                                </Chip>
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  iconOnly
                                  leadingIcon={RiRefreshLine}
                                  aria-label={`Retry ${item.file.name}`}
                                  onClick={() => retryItem(item)}
                                />
                              </>
                            )}
                            {item.status !== "done" && (
                              <Button
                                variant="secondary"
                                size="xs"
                                iconOnly
                                leadingIcon={RiCloseLine}
                                aria-label={`Remove or cancel ${item.file.name}`}
                                onClick={() => cancelItem(item.id)}
                              />
                            )}
                          </div>
                        </div>

                        {(item.status === "uploading" || item.status === "done") && (
                          <ProgressBar
                            aria-label={`Progress for ${item.file.name}`}
                            value={item.progress}
                            size="sm"
                          />
                        )}

                        {item.error && (
                          <p className="text-caption-1-regular text-text-error-primary">
                            {item.error}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </ModalBody>
          <ModalFooter>
            <Button
              variant="secondary"
              disabled={isRunning}
              onClick={close}
            >
              Close
            </Button>
            <Button
              disabled={isRunning || pendingCount === 0}
              onClick={handleStartUpload}
            >
              {isRunning
                ? "Uploading..."
                : `Upload ${pendingCount > 0 ? `(${pendingCount})` : ""}`}
            </Button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
