"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RiDeleteBinLine,
  RiFolderLine,
  RiHistoryLine,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import {
  AlertDialog,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes, formatDate } from "@/utils/format";

interface TrashFolder {
  id: string;
  name: string;
  originalLocation: string;
  deletedBy: string;
  deletedAt: string | null;
  scheduledPurgeAt: string | null;
}

interface TrashFile {
  id: string;
  name: string;
  extension: string;
  sizeBytes: number;
  originalLocation: string;
  deletedBy: string;
  deletedAt: string | null;
  scheduledPurgeAt: string | null;
}

export function TrashClient({ canPurge }: { canPurge: boolean }) {
  const [folders, setFolders] = useState<TrashFolder[]>([]);
  const [files, setFiles] = useState<TrashFile[]>([]);
  const [restoreFolders, setRestoreFolders] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [restoreModalItems, setRestoreModalItems] = useState<
    { type: "FILE" | "FOLDER"; id: string }[] | null
  >(null);
  const [targetFolderId, setTargetFolderId] = useState("original");
  const [purgeItems, setPurgeItems] = useState<
    { type: "FILE" | "FOLDER"; id: string }[] | null
  >(null);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/trash");
      if (res.ok) {
        const data = await res.json();
        setFolders(data.folders ?? []);
        setFiles(data.files ?? []);
        setRestoreFolders(data.restoreFolders ?? []);
        setSelected(new Set());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  const allItems: { key: string; type: "FILE" | "FOLDER"; id: string }[] = [
    ...folders.map((f) => ({ key: `FOLDER:${f.id}`, type: "FOLDER" as const, id: f.id })),
    ...files.map((f) => ({ key: `FILE:${f.id}`, type: "FILE" as const, id: f.id })),
  ];

  const selectedItems = allItems.filter((i) => selected.has(i.key));

  async function handleRestore(items: { type: "FILE" | "FOLDER"; id: string }[]) {
    const res = await fetch("/api/trash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "restore",
        items,
        ...(targetFolderId !== "original"
          ? { targetFolderId: targetFolderId === "root" ? null : targetFolderId }
          : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Restore failed", { description: data.error });
      return;
    }
    toast.success(data.message);
    setRestoreModalItems(null);
    await loadTrash();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Trash & Recovery"
        description="Soft-deleted folders and files are retained for 30 days before permanent deletion."
        actions={
          selectedItems.length > 0 ? (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiHistoryLine}
                onClick={() => {
                  setTargetFolderId("original");
                  setRestoreModalItems(selectedItems);
                }}
              >
                Restore ({selectedItems.length})
              </Button>
              {canPurge && (
                <Button
                  variant="danger"
                  size="small"
                  leadingIcon={RiDeleteBinLine}
                  onClick={() => setPurgeItems(selectedItems)}
                >
                  Delete permanently
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {loading ? (
        <Skeleton className="h-80 w-full rounded-3xl" />
      ) : allItems.length === 0 ? (
        <EmptyState
          icon={RiDeleteBinLine}
          title="Trash is empty"
          description="Deleted folders and files will appear here until restored or permanently purged."
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border-button-default bg-background-primary-default">
          <table className="bui-table">
            <thead>
              <tr>
                <th>
                  <Checkbox
                    aria-label="Select all trash items"
                    isSelected={selected.size === allItems.length && allItems.length > 0}
                    onChange={(c) =>
                      setSelected(c ? new Set(allItems.map((i) => i.key)) : new Set())
                    }
                  />
                </th>
                <th>Name</th>
                <th>Original location</th>
                <th>Deleted by</th>
                <th>Deleted date</th>
                <th>Scheduled purge</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {folders.map((f) => {
                const key = `FOLDER:${f.id}`;
                return (
                  <tr key={key}>
                    <td>
                      <Checkbox
                        aria-label={`Select ${f.name}`}
                        isSelected={selected.has(key)}
                        onChange={(c) =>
                          setSelected((prev) => {
                            const n = new Set(prev);
                            if (c) n.add(key);
                            else n.delete(key);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td>
                      <span className="flex items-center gap-2 font-medium text-text-primary">
                        <RiFolderLine className="size-4 text-accent-600" aria-hidden />
                        {f.name}
                        <Chip variant="caption" color="soft">Folder</Chip>
                      </span>
                    </td>
                    <td>{f.originalLocation}</td>
                    <td>{f.deletedBy}</td>
                    <td>{formatDate(f.deletedAt)}</td>
                    <td>{formatDate(f.scheduledPurgeAt)}</td>
                    <td className="text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="secondary"
                          leadingIcon={RiHistoryLine}
                          onClick={() => handleRestore([{ type: "FOLDER", id: f.id }])}
                        >
                          Restore
                        </Button>
                        {canPurge && (
                          <Button
                            size="xs"
                            variant="danger"
                            iconOnly
                            leadingIcon={RiDeleteBinLine}
                            aria-label={`Permanently delete ${f.name}`}
                            onClick={() => setPurgeItems([{ type: "FOLDER", id: f.id }])}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {files.map((f) => {
                const key = `FILE:${f.id}`;
                return (
                  <tr key={key}>
                    <td>
                      <Checkbox
                        aria-label={`Select ${f.name}`}
                        isSelected={selected.has(key)}
                        onChange={(c) =>
                          setSelected((prev) => {
                            const n = new Set(prev);
                            if (c) n.add(key);
                            else n.delete(key);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td>
                      <span className="flex items-center gap-2 text-text-primary">
                        <FileTypeIcon extension={f.extension} size="sm" />
                        <span>{f.name}</span>
                        <span className="text-caption-1-regular text-text-tertiary">
                          ({formatBytes(f.sizeBytes)})
                        </span>
                      </span>
                    </td>
                    <td>{f.originalLocation}</td>
                    <td>{f.deletedBy}</td>
                    <td>{formatDate(f.deletedAt)}</td>
                    <td>{formatDate(f.scheduledPurgeAt)}</td>
                    <td className="text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="secondary"
                          leadingIcon={RiHistoryLine}
                          onClick={() => handleRestore([{ type: "FILE", id: f.id }])}
                        >
                          Restore
                        </Button>
                        {canPurge && (
                          <Button
                            size="xs"
                            variant="danger"
                            iconOnly
                            leadingIcon={RiDeleteBinLine}
                            aria-label={`Permanently delete ${f.name}`}
                            onClick={() => setPurgeItems([{ type: "FILE", id: f.id }])}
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
      )}

      {/* Restore Destination Modal */}
      <Modal
        isOpen={Boolean(restoreModalItems)}
        onOpenChange={(o) => !o && setRestoreModalItems(null)}
        size="sm"
      >
        {({ close }) => (
          <>
            <ModalHeader title="Restore selected items" />
            <ModalBody>
              <Select
                label="Restore destination"
                selectedKey={targetFolderId}
                onSelectionChange={(k) => k && setTargetFolderId(String(k))}
                triggerClassName="w-full"
              >
                <SelectItem id="original" textValue="Original location">
                  Original location (if available)
                </SelectItem>
                <SelectItem id="root" textValue="Root Workspace">
                  Root Workspace
                </SelectItem>
                {restoreFolders.map((f) => (
                  <SelectItem key={f.id} id={f.id} textValue={f.name}>
                    {f.name}
                  </SelectItem>
                ))}
              </Select>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button
                onClick={() => restoreModalItems && handleRestore(restoreModalItems)}
              >
                Restore
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Permanent Purge Confirmation */}
      <AlertDialog
        isOpen={Boolean(purgeItems)}
        onOpenChange={(o) => !o && setPurgeItems(null)}
        title="Permanently delete selected items?"
        description="This action permanently deletes the files, version history, and storage objects. This cannot be undone."
        confirmLabel="Delete permanently"
        onConfirm={async () => {
          if (!purgeItems) return;
          const res = await fetch("/api/trash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "purge", items: purgeItems }),
          });
          const data = await res.json();
          if (!res.ok) {
            toast.error("Purge failed", { description: data.error });
            throw new Error(data.error);
          }
          toast.success(data.message);
          await loadTrash();
        }}
      />
    </div>
  );
}
