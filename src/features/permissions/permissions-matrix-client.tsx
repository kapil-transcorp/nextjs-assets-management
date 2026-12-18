"use client";

import { useCallback, useEffect, useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiShieldKeyholeLine } from "@remixicon/react";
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
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Switch } from "@/components/base/switch/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/base/table/table";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { PERMISSION_ACTION_LIST } from "@/config/constants";
import { formatDate } from "@/utils/format";

interface MatrixRule {
  id: string;
  effect: "ALLOW" | "DENY";
  actions: string[];
  inheritToChildren: boolean;
  expiresAt: string | null;
  subjectType: string;
  subjectId: string;
  subjectName: string;
}

export function PermissionsMatrixClient() {
  const [resourceType, setResourceType] = useState<"FOLDER" | "FILE">("FOLDER");
  const [resourceId, setResourceId] = useState("");
  const [folders, setFolders] = useState<{ id: string; name: string }[]>([]);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{
    users: { id: string; name: string; email: string }[];
    groups: { id: string; name: string }[];
    roles: { id: string; name: string }[];
  }>({ users: [], groups: [], roles: [] });
  const [rules, setRules] = useState<MatrixRule[]>([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [subjectType, setSubjectType] = useState<"USER" | "GROUP" | "ROLE">("USER");
  const [subjectId, setSubjectId] = useState("");
  const [effect, setEffect] = useState<"ALLOW" | "DENY">("ALLOW");
  const [inheritToChildren, setInheritToChildren] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");
  const [selectedActions, setSelectedActions] = useState<Set<string>>(
    new Set(["VIEW", "PREVIEW"]),
  );
  const [saving, setSaving] = useState(false);

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ resourceType });
      if (resourceId) qs.set("resourceId", resourceId);
      const res = await fetch(`/api/permissions?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setFolders(data.resources?.folders ?? []);
      setFiles(data.resources?.files ?? []);
      setSubjects(
        data.subjects ?? { users: [], groups: [], roles: [] },
      );
      setRules(data.rules ?? []);
      if (!resourceId) {
        const firstId =
          resourceType === "FOLDER"
            ? data.resources?.folders?.[0]?.id
            : data.resources?.files?.[0]?.id;
        if (firstId) setResourceId(firstId);
      }
    } finally {
      setLoading(false);
    }
  }, [resourceType, resourceId]);

  useEffect(() => {
    void loadMatrix();
  }, [loadMatrix]);

  const resourceList = resourceType === "FOLDER" ? folders : files;
  const subjectList =
    subjectType === "USER"
      ? subjects.users.map((u) => ({ id: u.id, label: `${u.name} (${u.email})` }))
      : subjectType === "GROUP"
        ? subjects.groups.map((g) => ({ id: g.id, label: g.name }))
        : subjects.roles.map((r) => ({ id: r.id, label: r.name }));

  async function handleSaveRule() {
    if (!resourceId || !subjectId || selectedActions.size === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceType,
          resourceId,
          subjectType,
          subjectId,
          effect,
          actions: [...selectedActions],
          inheritToChildren,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save rule.");
      toast.success("Permission matrix updated");
      setAddOpen(false);
      await loadMatrix();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    const qs = new URLSearchParams({
      ruleId,
      resourceType,
      resourceId,
    });
    const res = await fetch(`/api/permissions?${qs.toString()}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Rule removed");
      await loadMatrix();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Permission Matrix"
        description="Configure deny-by-default folder and file access, inheritance, temporary expiration, and explicit overrides."
        actions={
          <Button
            leadingIcon={RiAddLine}
            disabled={!resourceId}
            onClick={() => setAddOpen(true)}
          >
            Add permission rule
          </Button>
        }
      />

      {/* Resource Selector Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
        <SegmentedControl
          aria-label="Resource type"
          selectedKeys={[resourceType]}
          onSelectionChange={(keys) => {
            const next = [...(keys as Set<string>)][0] as "FOLDER" | "FILE";
            if (next) {
              setResourceType(next);
              setResourceId("");
            }
          }}
        >
          <SegmentedControlItem id="FOLDER">Folders</SegmentedControlItem>
          <SegmentedControlItem id="FILE">Files</SegmentedControlItem>
        </SegmentedControl>

        <Select
          aria-label="Select resource"
          selectedKey={resourceId || undefined}
          onSelectionChange={(k) => k && setResourceId(String(k))}
          placeholder="Select folder or file..."
          className="min-w-[260px]"
          triggerClassName="w-full"
        >
          {resourceList.map((r) => (
            <SelectItem key={r.id} id={r.id} textValue={r.name}>
              {r.name}
            </SelectItem>
          ))}
        </Select>

        <p className="text-caption-1-regular text-text-secondary">
          Rule precedence: Explicit DENY overrides ALLOW within each level; direct rules override inherited folder rules.
        </p>
      </div>

      {/* Matrix Table */}
      {loading ? (
        <Skeleton className="h-80 w-full rounded-3xl" />
      ) : rules.length === 0 ? (
        <EmptyState
          icon={RiShieldKeyholeLine}
          title="No explicit permission rules on this resource"
          description="Only owners, role rules, and inherited parent folder rules currently grant access."
          action={
            resourceId ? (
              <Button leadingIcon={RiAddLine} onClick={() => setAddOpen(true)}>
                Add permission rule
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section className="overflow-x-auto rounded-2xl border border-border-table bg-background-primary-default pt-1">
          <Table aria-label="Granular permission matrix" selectionMode="none" className="min-w-[1100px]">
            <TableHeader>
              <TableColumn id="subject" isRowHeader>Subject</TableColumn>
              <TableColumn id="effect">Effect</TableColumn>
              {PERMISSION_ACTION_LIST.map((action) => (
                <TableColumn key={action} id={action} className="text-center">
                  {action.replace("_", " ")}
                </TableColumn>
              ))}
              <TableColumn id="inherit">Inherit</TableColumn>
              <TableColumn id="expires">Expires</TableColumn>
              <TableColumn id="actions" className="text-end">Revoke</TableColumn>
            </TableHeader>
            <TableBody>
              {rules.map((rule) => (
                <TableRow key={rule.id} id={rule.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="text-body-2-medium text-text-primary">
                        {rule.subjectName}
                      </span>
                      <span className="text-caption-2-regular text-text-tertiary">
                        {rule.subjectType}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Chip
                      variant="caption"
                      color={rule.effect === "DENY" ? "rose" : "lime"}
                    >
                      {rule.effect}
                    </Chip>
                  </TableCell>
                  {PERMISSION_ACTION_LIST.map((action) => (
                    <TableCell key={action} className="text-center">
                      <Checkbox
                        aria-label={`${rule.subjectName} ${action}`}
                        isSelected={rule.actions.includes(action)}
                        isReadOnly
                      />
                    </TableCell>
                  ))}
                  <TableCell>
                    <Switch
                      aria-label="Inherit to subfolders"
                      size="sm"
                      isSelected={rule.inheritToChildren}
                      isDisabled
                    />
                  </TableCell>
                  <TableCell className="text-caption-1-regular text-text-secondary">
                    {rule.expiresAt ? formatDate(rule.expiresAt) : "Never"}
                  </TableCell>
                  <TableCell className="text-end">
                    <Button
                      variant="danger"
                      size="xs"
                      iconOnly
                      leadingIcon={RiDeleteBinLine}
                      aria-label={`Remove rule for ${rule.subjectName}`}
                      onClick={() => handleDeleteRule(rule.id)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      {/* Add Rule Modal */}
      <Modal isOpen={addOpen} onOpenChange={setAddOpen} size="lg">
        {({ close }) => (
          <>
            <ModalHeader
              title="Add permission rule"
              description="Assign custom access combinations with optional inheritance and expiration."
            />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Select
                    label="Subject type"
                    selectedKey={subjectType}
                    onSelectionChange={(k) => {
                      setSubjectType(k as "USER" | "GROUP" | "ROLE");
                      setSubjectId("");
                    }}
                    triggerClassName="w-full"
                  >
                    <SelectItem id="USER" textValue="User">User</SelectItem>
                    <SelectItem id="GROUP" textValue="Group">Group</SelectItem>
                    <SelectItem id="ROLE" textValue="Role">Role</SelectItem>
                  </Select>

                  <Select
                    label="Subject"
                    selectedKey={subjectId || undefined}
                    onSelectionChange={(k) => k && setSubjectId(String(k))}
                    placeholder="Select..."
                    triggerClassName="w-full"
                  >
                    {subjectList.map((s) => (
                      <SelectItem key={s.id} id={s.id} textValue={s.label}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </Select>

                  <Select
                    label="Rule effect"
                    selectedKey={effect}
                    onSelectionChange={(k) => k && setEffect(k as "ALLOW" | "DENY")}
                    triggerClassName="w-full"
                  >
                    <SelectItem id="ALLOW" textValue="Allow">Allow</SelectItem>
                    <SelectItem id="DENY" textValue="Deny (explicit block)">
                      Deny (explicit block)
                    </SelectItem>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {PERMISSION_ACTION_LIST.map((action) => (
                    <Checkbox
                      key={action}
                      size="sm"
                      isSelected={selectedActions.has(action)}
                      onChange={(c) => {
                        setSelectedActions((prev) => {
                          const next = new Set(prev);
                          if (c) next.add(action);
                          else next.delete(action);
                          return next;
                        });
                      }}
                    >
                      {action.replace("_", " ")}
                    </Checkbox>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-separator-border pt-3">
                  {resourceType === "FOLDER" && (
                    <Switch
                      isSelected={inheritToChildren}
                      onChange={setInheritToChildren}
                    >
                      Inherit to nested folders &amp; files
                    </Switch>
                  )}
                  <Input
                    label="Expires on (optional)"
                    type="date"
                    value={expiresAt}
                    onChange={setExpiresAt}
                    className="w-56"
                  />
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button
                disabled={saving || !subjectId || selectedActions.size === 0}
                onClick={handleSaveRule}
              >
                {saving ? "Saving..." : "Save rule"}
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
