"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RiDeleteBinLine,
  RiDownload2Line,
  RiEditLine,
  RiHistoryLine,
  RiStarFill,
  RiStarLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import {
  AlertDialog,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Tabs, Tab, TabList, TabPanel } from "@/components/base/tabs/tabs";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { FilePreviewViewer } from "@/features/assets/file-preview-viewer";
import { formatBytes, formatDate } from "@/utils/format";

interface FileVersionItem {
  id: string;
  versionNumber: number;
  sizeBytes: number;
  checksumSha256: string;
  mimeType: string;
  notes: string | null;
  uploadedBy: { id: string; name: string; email: string };
  createdAt: string;
}

interface FileDetailData {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  detectedMimeType: string | null;
  sizeBytes: number;
  checksumSha256: string;
  currentVersionNumber: number;
  description: string | null;
  quarantineStatus: string;
  folder: { id: string; name: string } | null;
  department: { id: string; name: string } | null;
  owner: { id: string; name: string; email: string };
  isFavorite: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  allowedActions: string[];
  prevFileId: string | null;
  nextFileId: string | null;
  versions: FileVersionItem[];
  permissions: {
    id: string;
    effect: string;
    actions: string[];
    expiresAt: string | null;
    subjectType: string;
    subjectName: string;
  }[];
}

export function FileDetailClient({ fileId }: { fileId: string }) {
  const router = useRouter();
  const [file, setFile] = useState<FileDetailData | null>(null);
  const [loading, setLoading] = useState(true);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editTags, setEditTags] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  const [newVersionOpen, setNewVersionOpen] = useState(false);
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionNotes, setVersionNotes] = useState("");
  const [uploadingVersion, setUploadingVersion] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<number[]>([]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/files/${fileId}`);
      if (!res.ok) {
        toast.error("File inaccessible or not found");
        router.push("/dashboard/assets");
        return;
      }
      const data = await res.json();
      setFile(data.file);
    } finally {
      setLoading(false);
    }
  }, [fileId, router]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function toggleFavorite() {
    if (!file) return;
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceType: "FILE", fileId: file.id }),
    });
    if (res.ok) {
      setFile((prev) =>
        prev ? { ...prev, isFavorite: !prev.isFavorite } : prev,
      );
    }
  }

  async function handleSaveMetadata() {
    if (!file) return;
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/files/${file.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim() || null,
          tags: editTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");
      toast.success("File updated");
      setEditOpen(false);
      await loadDetail();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleUploadVersion() {
    if (!file || !versionFile) return;
    setUploadingVersion(true);
    try {
      const fd = new FormData();
      fd.append("file", versionFile);
      if (versionNotes.trim()) fd.append("notes", versionNotes.trim());
      const res = await fetch(`/api/files/${file.id}/versions`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload version.");
      toast.success(data.message || "New version uploaded");
      setNewVersionOpen(false);
      setVersionFile(null);
      setVersionNotes("");
      await loadDetail();
    } catch (err) {
      toast.error("Upload failed", { description: (err as Error).message });
    } finally {
      setUploadingVersion(false);
    }
  }

  async function handleRestoreVersion(versionNumber: number) {
    if (!file) return;
    const res = await fetch(`/api/files/${file.id}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionNumber }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Restore failed", { description: data.error });
      return;
    }
    toast.success(data.message);
    await loadDetail();
  }

  if (loading || !file) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-12 w-80 rounded-xl" />
        <Skeleton className="h-[520px] w-full rounded-3xl" />
      </div>
    );
  }

  const canEdit =
    file.allowedActions.includes("EDIT") ||
    file.allowedActions.includes("RENAME");
  const canRestore = file.allowedActions.includes("RESTORE");
  const canDelete = file.allowedActions.includes("DELETE");
  const canPreview = file.allowedActions.includes("PREVIEW");
  const canDownload = file.allowedActions.includes("DOWNLOAD");

  const comparedVersions = file.versions.filter((v) =>
    compareIds.includes(v.versionNumber),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={file.name}
        description={`${file.folder ? `Folder: ${file.folder.name}` : "Root Workspace"} · Version v${file.currentVersionNumber} · ${formatBytes(file.sizeBytes)}`}
        badge={
          <Chip variant="caption" color="blue">
            v{file.currentVersionNumber}
          </Chip>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              iconOnly
              leadingIcon={file.isFavorite ? RiStarFill : RiStarLine}
              aria-label={
                file.isFavorite ? "Remove favorite" : "Add to favorites"
              }
              onClick={toggleFavorite}
            />
            {canEdit && (
              <>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiEditLine}
                  onClick={() => {
                    setEditName(file.name);
                    setEditDesc(file.description ?? "");
                    setEditTags(file.tags.join(", "));
                    setEditOpen(true);
                  }}
                >
                  Edit metadata
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiUploadCloud2Line}
                  onClick={() => setNewVersionOpen(true)}
                >
                  Upload new version
                </Button>
              </>
            )}
            {canDelete && (
              <Button
                variant="danger"
                size="small"
                iconOnly
                leadingIcon={RiDeleteBinLine}
                aria-label="Move to Trash"
                onClick={() => setDeleteOpen(true)}
              />
            )}
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        {/* Previewer */}
        <FilePreviewViewer
          fileId={file.id}
          fileName={file.name}
          extension={file.extension}
          mimeType={file.mimeType}
          sizeBytes={file.sizeBytes}
          currentVersionNumber={file.currentVersionNumber}
          versions={file.versions}
          canPreview={canPreview}
          canDownload={canDownload}
          prevFileId={file.prevFileId}
          nextFileId={file.nextFileId}
        />

        {/* Right Info / Versions / Permissions Panel */}
        <aside className="flex flex-col rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <Tabs defaultSelectedKey="details">
            <TabList aria-label="File panels" className="mb-4">
              <Tab id="details">Details</Tab>
              <Tab id="versions">Versions ({file.versions.length})</Tab>
            </TabList>

            <TabPanel id="details">
              <div className="flex flex-col gap-4">
                <div>
                  <p className="text-caption-1-medium text-text-tertiary">
                    Description
                  </p>
                  <p className="mt-1 text-body-regular text-text-primary">
                    {file.description || "No description added."}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t border-separator-border pt-3 text-body-2-regular">
                  <div>
                    <dt className="text-caption-1-regular text-text-tertiary">
                      Owner
                    </dt>
                    <dd className="text-text-primary">{file.owner.name}</dd>
                  </div>
                  <div>
                    <dt className="text-caption-1-regular text-text-tertiary">
                      MIME Type
                    </dt>
                    <dd className="truncate text-text-primary">{file.mimeType}</dd>
                  </div>
                  <div>
                    <dt className="text-caption-1-regular text-text-tertiary">
                      Security scan
                    </dt>
                    <dd>
                      <Chip variant="caption" color="lime">
                        {file.quarantineStatus}
                      </Chip>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption-1-regular text-text-tertiary">
                      Uploaded
                    </dt>
                    <dd className="text-text-primary">
                      {formatDate(file.createdAt, { includeTime: true })}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption-1-regular text-text-tertiary">
                      Modified
                    </dt>
                    <dd className="text-text-primary">
                      {formatDate(file.updatedAt, { includeTime: true })}
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-separator-border pt-3">
                  <p className="text-caption-1-regular text-text-tertiary">
                    SHA-256 Checksum
                  </p>
                  <p className="mt-1 break-all font-mono text-caption-2-regular text-text-secondary">
                    {file.checksumSha256}
                  </p>
                </div>

                <div className="border-t border-separator-border pt-3">
                  <p className="mb-1.5 text-caption-1-regular text-text-tertiary">
                    Tags
                  </p>
                  {file.tags.length === 0 ? (
                    <p className="text-caption-1-regular text-text-secondary">
                      No tags assigned.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {file.tags.map((tag) => (
                        <Chip key={tag} variant="caption" color="soft">
                          {tag}
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>

                {file.folder && (
                  <div className="border-t border-separator-border pt-3">
                    <Link
                      href={`/dashboard/folders/${file.folder.id}`}
                      className="text-body-2-medium text-accent-600 hover:underline"
                    >
                      Open parent folder: {file.folder.name}
                    </Link>
                  </div>
                )}
              </div>
            </TabPanel>

            <TabPanel id="versions">
              <div className="flex flex-col gap-3">
                <p className="text-caption-1-regular text-text-secondary">
                  Select up to 2 versions to compare metadata, or restore a previous version safely.
                </p>

                {comparedVersions.length === 2 && (
                  <div className="rounded-xl border border-border-button-default bg-background-secondary-default p-3 text-caption-1-regular">
                    <p className="mb-1 font-medium text-text-primary">
                      Comparing v{comparedVersions[0].versionNumber} vs v
                      {comparedVersions[1].versionNumber}
                    </p>
                    <p className="text-text-secondary">
                      Size delta:{" "}
                      {formatBytes(
                        Math.abs(
                          comparedVersions[0].sizeBytes -
                            comparedVersions[1].sizeBytes,
                        ),
                      )}
                    </p>
                    <p className="text-text-secondary">
                      Checksums:{" "}
                      {comparedVersions[0].checksumSha256 ===
                      comparedVersions[1].checksumSha256
                        ? "Identical content"
                        : "Modified content"}
                    </p>
                  </div>
                )}

                {file.versions.map((v) => {
                  const isCurrent =
                    v.versionNumber === file.currentVersionNumber;
                  const isCompared = compareIds.includes(v.versionNumber);
                  return (
                    <div
                      key={v.id}
                      className="flex flex-col gap-2 rounded-2xl border border-border-button-default bg-background-secondary-default p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Chip
                            variant="caption"
                            color={isCurrent ? "blue" : "soft"}
                          >
                            v{v.versionNumber}
                          </Chip>
                          <span className="text-caption-1-medium text-text-primary">
                            {formatBytes(v.sizeBytes)}
                          </span>
                        </div>
                        <span className="text-caption-2-regular text-text-tertiary">
                          {formatDate(v.createdAt, { includeTime: true })}
                        </span>
                      </div>

                      <p className="text-caption-1-regular text-text-secondary">
                        Uploaded by {v.uploadedBy.name}
                        {v.notes ? ` · ${v.notes}` : ""}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {canDownload && (
                          <a
                            href={`/api/files/${file.id}/content?version=${v.versionNumber}`}
                            className="inline-flex h-6 items-center gap-1 rounded-sm border border-border-button-default bg-background-primary-default px-2 text-caption-1-semibold text-text-primary hover:bg-background-primary-hover"
                          >
                            <RiDownload2Line className="size-3" aria-hidden />
                            Download
                          </a>
                        )}
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() =>
                            setCompareIds((prev) =>
                              isCompared
                                ? prev.filter((n) => n !== v.versionNumber)
                                : [...prev.slice(-1), v.versionNumber],
                            )
                          }
                        >
                          {isCompared ? "Comparing" : "Compare"}
                        </Button>
                        {!isCurrent && canRestore && (
                          <Button
                            variant="secondary"
                            size="xs"
                            leadingIcon={RiHistoryLine}
                            onClick={() =>
                              handleRestoreVersion(v.versionNumber)
                            }
                          >
                            Restore
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </TabPanel>
          </Tabs>
        </aside>
      </div>

      {/* Edit Metadata Modal */}
      <Modal isOpen={editOpen} onOpenChange={setEditOpen} size="md">
        {({ close }) => (
          <>
            <ModalHeader title="Edit file & metadata" />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Input
                  label="File name"
                  value={editName}
                  onChange={setEditName}
                  isRequired
                />
                <Textarea
                  label="Description"
                  value={editDesc}
                  onChange={setEditDesc}
                />
                <Input
                  label="Tags (comma-separated)"
                  value={editTags}
                  onChange={setEditTags}
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button disabled={savingMeta} onClick={handleSaveMetadata}>
                Save
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Upload New Version Modal */}
      <Modal
        isOpen={newVersionOpen}
        onOpenChange={setNewVersionOpen}
        size="md"
      >
        {({ close }) => (
          <>
            <ModalHeader
              title="Upload new version"
              description={`Will create v${file.currentVersionNumber + 1} for "${file.name}"`}
            />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <input
                  type="file"
                  aria-label="Choose new file version"
                  onChange={(e) =>
                    setVersionFile(e.target.files?.[0] ?? null)
                  }
                  className="block w-full rounded-xl border border-border-button-default bg-background-secondary-default p-3 text-body-2-regular text-text-primary"
                />
                <Textarea
                  label="Version notes"
                  value={versionNotes}
                  onChange={setVersionNotes}
                  placeholder="Describe what changed in this revision..."
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button
                disabled={uploadingVersion || !versionFile}
                onClick={handleUploadVersion}
              >
                {uploadingVersion ? "Uploading..." : "Upload version"}
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <AlertDialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Move file to Trash?"
        description={`"${file.name}" will be moved to Trash and remain recoverable for 30 days.`}
        confirmLabel="Move to Trash"
        onConfirm={async () => {
          const res = await fetch(`/api/files/${file.id}`, {
            method: "DELETE",
          });
          if (!res.ok) {
            const d = await res.json();
            toast.error("Delete failed", { description: d.error });
            throw new Error(d.error);
          }
          toast.success("Moved to Trash");
          router.push("/dashboard/assets");
        }}
      />
    </div>
  );
}
