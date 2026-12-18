"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RiArrowLeftLine, RiFolderLine } from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button, ButtonLink } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { Meter } from "@/components/base/meter/meter";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Switch } from "@/components/base/switch/switch";
import { Tab, TabList, TabPanel, Tabs } from "@/components/base/tabs/tabs";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes, formatDate } from "@/utils/format";

interface DeptDetail {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  adminUser: { id: string; name: string; email: string } | null;
  quotaBytes: number | null;
  usedBytes: number;
  members: { id: string; name: string; email: string; designation: string | null; isDeptAdmin: boolean }[];
  folders: { id: string; name: string; fileCount: number; updatedAt: string }[];
  files: { id: string; name: string; extension: string; sizeBytes: number; updatedAt: string }[];
  activity: { id: string; action: string; description: string; actorName: string; createdAt: string }[];
}

export function DepartmentDetailClient({
  departmentId,
  canEdit,
  allUsers,
}: {
  departmentId: string;
  canEdit: boolean;
  allUsers: { id: string; name: string; email: string }[];
}) {
  const router = useRouter();
  const [dept, setDept] = useState<DeptDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [adminUserId, setAdminUserId] = useState("none");
  const [quotaGb, setQuotaGb] = useState("");
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const loadDept = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/departments/${departmentId}`);
      if (!res.ok) {
        toast.error("Unable to load department");
        router.push("/dashboard/departments");
        return;
      }
      const data = await res.json();
      const d: DeptDetail = data.department;
      setDept(d);
      setName(d.name);
      setDescription(d.description ?? "");
      setIsActive(d.isActive);
      setAdminUserId(d.adminUser?.id ?? "none");
      setQuotaGb(
        d.quotaBytes
          ? String(Math.round((d.quotaBytes / (1024 * 1024 * 1024)) * 10) / 10)
          : "",
      );
      setMemberIds(new Set(d.members.map((m) => m.id)));
    } finally {
      setLoading(false);
    }
  }, [departmentId, router]);

  useEffect(() => {
    void loadDept();
  }, [loadDept]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/departments/${departmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description || null,
          isActive,
          adminUserId: adminUserId === "none" ? null : adminUserId,
          quotaGb: quotaGb ? Number(quotaGb) : null,
          memberIds: [...memberIds],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update department.");
      toast.success("Department updated");
      await loadDept();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  if (loading || !dept) {
    return <Skeleton className="h-96 w-full rounded-3xl" />;
  }

  const pct =
    dept.quotaBytes && dept.quotaBytes > 0
      ? Math.min(100, (dept.usedBytes / dept.quotaBytes) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={dept.name}
        description={dept.description || "Department overview, assigned members, folders, and quota consumption."}
        badge={
          <Chip variant="caption" color={dept.isActive ? "lime" : "yellow"}>
            {dept.isActive ? "Active" : "Inactive"}
          </Chip>
        }
        actions={
          <ButtonLink
            variant="secondary"
            size="small"
            href="/dashboard/departments"
            leadingIcon={RiArrowLeftLine}
          >
            All departments
          </ButtonLink>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-2xl bg-background-secondary-default p-4">
          <p className="text-caption-1-medium text-text-secondary">Members</p>
          <p className="mt-1 text-title-1-medium text-text-primary">{dept.members.length}</p>
        </div>
        <div className="rounded-2xl bg-background-secondary-default p-4">
          <p className="text-caption-1-medium text-text-secondary">Folders</p>
          <p className="mt-1 text-title-1-medium text-text-primary">{dept.folders.length}</p>
        </div>
        <div className="rounded-2xl bg-background-secondary-default p-4">
          <p className="text-caption-1-medium text-text-secondary">Files</p>
          <p className="mt-1 text-title-1-medium text-text-primary">{dept.files.length}</p>
        </div>
        <div className="rounded-2xl bg-background-secondary-default p-4">
          <Meter
            label="Storage used"
            value={pct}
            valueLabel={
              dept.quotaBytes
                ? `${formatBytes(dept.usedBytes)} / ${formatBytes(dept.quotaBytes)}`
                : formatBytes(dept.usedBytes)
            }
          />
        </div>
      </div>

      <section className="rounded-3xl border border-border-button-default bg-background-primary-default p-6">
        <Tabs defaultSelectedKey="folders">
          <TabList aria-label="Department sections" className="mb-5">
            <Tab id="folders">Folders ({dept.folders.length})</Tab>
            <Tab id="files">Files ({dept.files.length})</Tab>
            <Tab id="members">Members ({dept.members.length})</Tab>
            <Tab id="activity">Activity ({dept.activity.length})</Tab>
            {canEdit && <Tab id="settings">Configuration</Tab>}
          </TabList>

          <TabPanel id="folders">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dept.folders.map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/folders/${f.id}`}
                  className="flex items-center justify-between rounded-2xl border border-border-button-default bg-background-secondary-default p-3.5 hover:bg-background-secondary-hover"
                >
                  <span className="flex items-center gap-2.5 text-body-2-medium text-text-primary">
                    <RiFolderLine className="size-4 text-accent-600" aria-hidden />
                    {f.name}
                  </span>
                  <span className="text-caption-1-regular text-text-secondary">
                    {f.fileCount} files
                  </span>
                </Link>
              ))}
            </div>
          </TabPanel>

          <TabPanel id="files">
            <div className="flex flex-col gap-2">
              {dept.files.map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/files/${f.id}`}
                  className="flex items-center justify-between rounded-xl p-2.5 hover:bg-background-secondary-hover"
                >
                  <span className="flex items-center gap-2.5">
                    <FileTypeIcon extension={f.extension} size="sm" />
                    <span className="text-body-2-medium text-text-primary">{f.name}</span>
                  </span>
                  <span className="text-caption-1-regular text-text-secondary">
                    {formatBytes(f.sizeBytes)} · {formatDate(f.updatedAt)}
                  </span>
                </Link>
              ))}
            </div>
          </TabPanel>

          <TabPanel id="members">
            <div className="flex flex-col gap-2">
              {dept.members.map((m) => (
                <Link
                  key={m.id}
                  href={`/dashboard/users/${m.id}`}
                  className="flex items-center justify-between rounded-xl bg-background-secondary-default p-3 hover:bg-background-secondary-hover"
                >
                  <div>
                    <p className="text-body-2-medium text-text-primary">{m.name}</p>
                    <p className="text-caption-1-regular text-text-secondary">
                      {m.email} · {m.designation || "Member"}
                    </p>
                  </div>
                  {m.isDeptAdmin && <Chip variant="caption" color="blue">Dept Admin</Chip>}
                </Link>
              ))}
            </div>
          </TabPanel>

          <TabPanel id="activity">
            <div className="flex flex-col gap-2">
              {dept.activity.map((a) => (
                <div key={a.id} className="rounded-xl bg-background-secondary-default p-3">
                  <p className="text-body-2-medium text-text-primary">{a.description}</p>
                  <p className="text-caption-1-regular text-text-tertiary">
                    {a.actorName} · {formatDate(a.createdAt, { includeTime: true })}
                  </p>
                </div>
              ))}
            </div>
          </TabPanel>

          {canEdit && (
            <TabPanel id="settings">
              <div className="flex max-w-2xl flex-col gap-4">
                <Input label="Department name" value={name} onChange={setName} />
                <Textarea label="Description" value={description} onChange={setDescription} />
                <Select
                  label="Department administrator"
                  selectedKey={adminUserId}
                  onSelectionChange={(k) => k && setAdminUserId(String(k))}
                  triggerClassName="w-full"
                >
                  <SelectItem id="none" textValue="None">None</SelectItem>
                  {allUsers.map((u) => (
                    <SelectItem key={u.id} id={u.id} textValue={u.name}>
                      {u.name} ({u.email})
                    </SelectItem>
                  ))}
                </Select>
                <Input label="Quota (GB)" type="number" value={quotaGb} onChange={setQuotaGb} />
                <div className="flex items-center justify-between rounded-2xl border border-border-button-default bg-background-secondary-default p-3">
                  <span className="text-body-2-medium text-text-primary">Department active</span>
                  <Switch aria-label="Department active" isSelected={isActive} onChange={setIsActive} />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-body-2-medium text-text-secondary">Assign employees</span>
                  <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto rounded-2xl border border-border-button-default p-3">
                    {allUsers.map((u) => (
                      <Checkbox
                        key={u.id}
                        size="sm"
                        isSelected={memberIds.has(u.id)}
                        onChange={(checked) => {
                          setMemberIds((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(u.id);
                            else next.delete(u.id);
                            return next;
                          });
                        }}
                      >
                        {u.name}
                      </Checkbox>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button disabled={saving} onClick={handleSave}>
                    {saving ? "Saving..." : "Save configuration"}
                  </Button>
                </div>
              </div>
            </TabPanel>
          )}
        </Tabs>
      </section>
    </div>
  );
}
