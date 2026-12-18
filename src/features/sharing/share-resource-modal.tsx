"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RiDeleteBinLine,
  RiFileCopyLine,
  RiLinkM,
  RiShareLine,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Select, SelectItem } from "@/components/base/select/select";
import { toast } from "@/components/base/toast/toast";
import { PERMISSION_ACTION_LIST } from "@/config/constants";
import { formatDate } from "@/utils/format";

interface PermissionEntry {
  id: string;
  effect: string;
  actions: string[];
  expiresAt: string | null;
  subjectType: string;
  subjectName: string;
}

interface ShareLinkEntry {
  id: string;
  tokenPrefix: string;
  hasPassword: boolean;
  maxDownloads: number | null;
  downloadCount: number;
  expiresAt: string | null;
}

export function ShareResourceModal({
  isOpen,
  onOpenChange,
  resourceType,
  resourceId,
  resourceName,
  onUpdated,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  resourceType: "FILE" | "FOLDER";
  resourceId: string;
  resourceName: string;
  onUpdated?: () => void;
}) {
  const [permissions, setPermissions] = useState<PermissionEntry[]>([]);
  const [shareLinks, setShareLinks] = useState<ShareLinkEntry[]>([]);
  const [externalEnabled, setExternalEnabled] = useState(false);
  const [users, setUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);

  const [subjectType, setSubjectType] = useState<"USER" | "GROUP">("USER");
  const [subjectId, setSubjectId] = useState("");
  const [selectedActions, setSelectedActions] = useState<Set<string>>(
    new Set(["VIEW", "PREVIEW", "DOWNLOAD"]),
  );
  const [expiresAt, setExpiresAt] = useState("");
  const [extPassword, setExtPassword] = useState("");
  const [extDays, setExtDays] = useState("7");
  const [extMaxDownloads, setExtMaxDownloads] = useState("");
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadSharing = useCallback(async () => {
    if (!isOpen) return;
    const res = await fetch(
      `/api/sharing?resourceType=${resourceType}&resourceId=${resourceId}`,
    );
    if (!res.ok) return;
    const data = await res.json();
    setPermissions(data.permissions ?? []);
    setShareLinks(data.shareLinks ?? []);
    setExternalEnabled(Boolean(data.externalSharingEnabled));
    setUsers(data.subjects?.users ?? []);
    setGroups(data.subjects?.groups ?? []);
    if (!subjectId && data.subjects?.users?.[0]?.id) {
      setSubjectId(data.subjects.users[0].id);
    }
  }, [isOpen, resourceType, resourceId, subjectId]);

  useEffect(() => {
    void loadSharing();
  }, [loadSharing]);

  const subjectOptions =
    subjectType === "USER"
      ? users.map((u) => ({ id: u.id, label: `${u.name} (${u.email})` }))
      : groups.map((g) => ({ id: g.id, label: g.name }));

  const internalUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/dashboard/${resourceType === "FILE" ? "files" : "folders"}/${resourceId}`
      : "";

  async function handleGrantInternal() {
    if (!subjectId || selectedActions.size === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/sharing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "internal",
          resourceType,
          resourceId,
          subjectType,
          subjectId,
          effect: "ALLOW",
          actions: [...selectedActions],
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to grant access.");
      toast.success("Access granted");
      await loadSharing();
      onUpdated?.();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateExternalLink() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/sharing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "external-link",
          resourceType,
          resourceId,
          password: extPassword || undefined,
          expiresInDays: Number(extDays) || 7,
          maxDownloads: extMaxDownloads ? Number(extMaxDownloads) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create link.");
      setGeneratedUrl(data.shareUrl);
      toast.success("External share link generated");
      await loadSharing();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(params: { permissionId?: string; linkId?: string }) {
    const qs = new URLSearchParams({
      resourceType,
      resourceId,
      ...(params.permissionId ? { permissionId: params.permissionId } : {}),
      ...(params.linkId ? { linkId: params.linkId } : {}),
    });
    const res = await fetch(`/api/sharing?${qs.toString()}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Access revoked");
      await loadSharing();
      onUpdated?.();
    }
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="lg">
      {({ close }) => (
        <>
          <ModalHeader
            title={`Share "${resourceName}"`}
            description="Assign granular internal permissions or copy an authorized workspace link."
            icon={RiShareLine}
          />
          <ModalBody>
            <div className="flex flex-col gap-5">
              {/* Authorized internal link */}
              <div className="flex items-end gap-2">
                <Input
                  label="Authorized internal link"
                  value={internalUrl}
                  isReadOnly
                  leadingIcon={RiLinkM}
                  className="flex-1"
                />
                <Button
                  variant="secondary"
                  leadingIcon={RiFileCopyLine}
                  onClick={() => {
                    void navigator.clipboard.writeText(internalUrl);
                    toast.success("Internal link copied");
                  }}
                >
                  Copy
                </Button>
              </div>

              {/* Grant internal access */}
              <div className="flex flex-col gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
                <h3 className="text-body-medium text-text-primary">
                  Grant internal access
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Share with"
                    selectedKey={subjectType}
                    onSelectionChange={(k) => {
                      const next = k as "USER" | "GROUP";
                      setSubjectType(next);
                      setSubjectId("");
                    }}
                    triggerClassName="w-full"
                  >
                    <SelectItem id="USER" textValue="Specific user">Specific user</SelectItem>
                    <SelectItem id="GROUP" textValue="Group">Group</SelectItem>
                  </Select>

                  <Select
                    label="Recipient"
                    selectedKey={subjectId || undefined}
                    onSelectionChange={(k) => k && setSubjectId(String(k))}
                    placeholder="Select recipient..."
                    triggerClassName="w-full"
                  >
                    {subjectOptions.map((opt) => (
                      <SelectItem key={opt.id} id={opt.id} textValue={opt.label}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-caption-1-medium text-text-secondary">
                    Allowed permissions
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {PERMISSION_ACTION_LIST.map((action) => (
                      <Checkbox
                        key={action}
                        size="sm"
                        isSelected={selectedActions.has(action)}
                        onChange={(checked) => {
                          setSelectedActions((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(action);
                            else next.delete(action);
                            return next;
                          });
                        }}
                      >
                        {action.replace("_", " ")}
                      </Checkbox>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <Input
                    label="Access expiration (optional)"
                    type="date"
                    value={expiresAt}
                    onChange={setExpiresAt}
                    className="w-56"
                  />
                  <Button
                    disabled={submitting || !subjectId || selectedActions.size === 0}
                    onClick={handleGrantInternal}
                  >
                    Grant access
                  </Button>
                </div>
              </div>

              {/* Existing Permissions */}
              {permissions.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-body-2-medium text-text-secondary">
                    Users &amp; groups with access
                  </h3>
                  {permissions.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-button-default bg-background-primary-default px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-body-2-medium text-text-primary">
                          {p.subjectName}{" "}
                          <Chip variant="caption" color="soft" className="ms-1">
                            {p.subjectType}
                          </Chip>
                        </p>
                        <p className="truncate text-caption-1-regular text-text-secondary">
                          {p.actions.join(", ")}
                          {p.expiresAt ? ` · Expires ${formatDate(p.expiresAt)}` : ""}
                        </p>
                      </div>
                      <Button
                        variant="danger"
                        size="xs"
                        iconOnly
                        leadingIcon={RiDeleteBinLine}
                        aria-label={`Revoke access for ${p.subjectName}`}
                        onClick={() => handleRevoke({ permissionId: p.id })}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* External Sharing (only when Super Admin enabled) */}
              {externalEnabled && (
                <div className="flex flex-col gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
                  <h3 className="text-body-medium text-text-primary">
                    External expiring link
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      label="Password (optional)"
                      type="password"
                      value={extPassword}
                      onChange={setExtPassword}
                    />
                    <Input
                      label="Expires in (days)"
                      type="number"
                      value={extDays}
                      onChange={setExtDays}
                    />
                    <Input
                      label="Max downloads"
                      type="number"
                      value={extMaxDownloads}
                      onChange={setExtMaxDownloads}
                      placeholder="Unlimited"
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      variant="secondary"
                      disabled={submitting}
                      onClick={handleCreateExternalLink}
                    >
                      Generate external link
                    </Button>
                  </div>
                  {generatedUrl && (
                    <div className="flex items-center gap-2 rounded-xl bg-background-primary-default p-2.5">
                      <span className="min-w-0 flex-1 truncate font-mono text-caption-1-regular text-text-primary">
                        {generatedUrl}
                      </span>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => {
                          void navigator.clipboard.writeText(generatedUrl);
                          toast.success("External link copied");
                        }}
                      >
                        Copy
                      </Button>
                    </div>
                  )}
                  {shareLinks.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between text-caption-1-regular text-text-secondary"
                    >
                      <span>
                        Link {l.tokenPrefix}… · {l.downloadCount}
                        {l.maxDownloads ? `/${l.maxDownloads}` : ""} downloads · Expires{" "}
                        {formatDate(l.expiresAt)}
                      </span>
                      <Button
                        variant="danger"
                        size="xs"
                        onClick={() => handleRevoke({ linkId: l.id })}
                      >
                        Revoke
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </ModalBody>
          <ModalFooter>
            <Button variant="secondary" onClick={close}>
              Done
            </Button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
