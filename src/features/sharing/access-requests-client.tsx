"use client";

import { useCallback, useEffect, useState } from "react";
import { RiAddLine, RiCheckLine, RiCloseLine, RiKey2Line } from "@remixicon/react";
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
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate } from "@/utils/format";

interface AccessRequestItem {
  id: string;
  resourceType: "FOLDER" | "FILE";
  resourceId: string;
  resourceName: string;
  requestedActions: string[];
  reason: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  requester: { id: string; name: string; email: string };
  reviewedBy: { id: string; name: string } | null;
  reviewNote: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export function AccessRequestsClient({ isReviewer }: { isReviewer: boolean }) {
  const [requests, setRequests] = useState<AccessRequestItem[]>([]);
  const [folders, setFolders] = useState<{ id: string; name: string }[]>([]);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [resourceType, setResourceType] = useState<"FOLDER" | "FILE">("FOLDER");
  const [resourceId, setResourceId] = useState("");
  const [actions, setActions] = useState<Set<string>>(new Set(["VIEW", "PREVIEW"]));
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/access-requests");
      if (res.ok) {
        const data = await res.json();
        setRequests(data.requests ?? []);
        setFolders(data.catalog?.folders ?? []);
        setFiles(data.catalog?.files ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  async function handleSubmitRequest() {
    if (!resourceId || actions.size === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/access-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceType,
          resourceId,
          requestedActions: [...actions],
          reason,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed.");
      toast.success("Access request submitted");
      setCreateOpen(false);
      setReason("");
      await loadRequests();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReview(requestId: string, decision: "APPROVED" | "REJECTED") {
    const res = await fetch("/api/access-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, decision }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Review failed", { description: data.error });
      return;
    }
    toast.success(data.message);
    await loadRequests();
  }

  const catalog = resourceType === "FOLDER" ? folders : files;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Access Management"
        description="Submit, review, approve, or decline granular asset access requests."
        actions={
          <Button leadingIcon={RiAddLine} onClick={() => setCreateOpen(true)}>
            Request access
          </Button>
        }
      />

      {loading ? (
        <Skeleton className="h-80 w-full rounded-3xl" />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={RiKey2Line}
          title="No access requests"
          description="Requests for elevated folder or file access will appear here."
          action={
            <Button leadingIcon={RiAddLine} onClick={() => setCreateOpen(true)}>
              Request access
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border-button-default bg-background-primary-default">
          <table className="bui-table">
            <thead>
              <tr>
                <th>Requester</th>
                <th>Resource</th>
                <th>Requested permissions</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Submitted</th>
                {isReviewer && <th className="text-end">Review</th>}
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>
                    <p className="text-body-2-medium text-text-primary">{r.requester.name}</p>
                    <p className="text-caption-1-regular text-text-tertiary">{r.requester.email}</p>
                  </td>
                  <td>
                    <Chip variant="caption" color="soft" className="me-1.5">
                      {r.resourceType}
                    </Chip>
                    {r.resourceName}
                  </td>
                  <td className="text-caption-1-regular text-text-secondary">
                    {r.requestedActions.join(", ")}
                  </td>
                  <td className="max-w-xs truncate text-text-secondary">
                    {r.reason || "—"}
                  </td>
                  <td>
                    <Chip
                      variant="caption"
                      color={
                        r.status === "APPROVED"
                          ? "lime"
                          : r.status === "REJECTED"
                            ? "rose"
                            : "yellow"
                      }
                    >
                      {r.status}
                    </Chip>
                  </td>
                  <td>{formatDate(r.createdAt)}</td>
                  {isReviewer && (
                    <td className="text-end">
                      {r.status === "PENDING" ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="xs"
                            leadingIcon={RiCheckLine}
                            onClick={() => handleReview(r.id, "APPROVED")}
                          >
                            Approve
                          </Button>
                          <Button
                            size="xs"
                            variant="danger"
                            leadingIcon={RiCloseLine}
                            onClick={() => handleReview(r.id, "REJECTED")}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-caption-1-regular text-text-tertiary">
                          By {r.reviewedBy?.name || "Admin"}
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={createOpen} onOpenChange={setCreateOpen} size="md">
        {({ close }) => (
          <>
            <ModalHeader title="Request asset access" />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Select
                  label="Resource type"
                  selectedKey={resourceType}
                  onSelectionChange={(k) => {
                    setResourceType(k as "FOLDER" | "FILE");
                    setResourceId("");
                  }}
                  triggerClassName="w-full"
                >
                  <SelectItem id="FOLDER" textValue="Folder">Folder</SelectItem>
                  <SelectItem id="FILE" textValue="File">File</SelectItem>
                </Select>
                <Select
                  label="Target resource"
                  selectedKey={resourceId || undefined}
                  onSelectionChange={(k) => k && setResourceId(String(k))}
                  placeholder="Select..."
                  triggerClassName="w-full"
                >
                  {catalog.map((c) => (
                    <SelectItem key={c.id} id={c.id} textValue={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  {["VIEW", "PREVIEW", "DOWNLOAD", "UPLOAD", "EDIT", "SHARE"].map((act) => (
                    <Checkbox
                      key={act}
                      size="sm"
                      isSelected={actions.has(act)}
                      onChange={(c) => {
                        setActions((prev) => {
                          const next = new Set(prev);
                          if (c) next.add(act);
                          else next.delete(act);
                          return next;
                        });
                      }}
                    >
                      {act}
                    </Checkbox>
                  ))}
                </div>
                <Textarea
                  label="Business justification"
                  value={reason}
                  onChange={setReason}
                  placeholder="Explain why you need access..."
                />
                <Input
                  label="Requested expiration (optional)"
                  type="date"
                  value={expiresAt}
                  onChange={setExpiresAt}
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button disabled={submitting || !resourceId} onClick={handleSubmitRequest}>
                Submit request
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
