"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RiAddLine, RiBuilding2Line } from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Meter } from "@/components/base/meter/meter";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { formatBytes } from "@/utils/format";

interface DepartmentCard {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  adminUser: { id: string; name: string; email: string } | null;
  quotaBytes: number | null;
  usedBytes: number;
  memberCount: number;
  folderCount: number;
  fileCount: number;
}

export function DepartmentsClient({
  canManage,
  users,
}: {
  canManage: boolean;
  users: { id: string; name: string; email: string }[];
}) {
  const searchParams = useSearchParams();
  const [departments, setDepartments] = useState<DepartmentCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(
    searchParams.get("create") === "1",
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [adminUserId, setAdminUserId] = useState<string>("none");
  const [quotaGb, setQuotaGb] = useState("25");
  const [submitting, setSubmitting] = useState(false);

  const loadDepts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/departments");
      if (res.ok) {
        const data = await res.json();
        setDepartments(data.departments ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDepts();
  }, [loadDepts]);

  async function handleCreate() {
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          adminUserId: adminUserId === "none" ? null : adminUserId,
          quotaGb: quotaGb ? Number(quotaGb) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create department.");
      toast.success("Department created");
      setCreateOpen(false);
      setName("");
      setDescription("");
      await loadDepts();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  const filtered = departments.filter((d) =>
    d.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Departments"
        description="Manage organizational units, department administrators, and storage quotas."
        actions={
          canManage ? (
            <Button
              leadingIcon={RiAddLine}
              onClick={() => setCreateOpen(true)}
            >
              Create department
            </Button>
          ) : undefined
        }
      />

      <SearchField
        aria-label="Search departments"
        placeholder="Filter departments..."
        value={search}
        onChange={setSearch}
        className="w-full sm:w-72"
      />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-3xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((dept) => {
            const pct =
              dept.quotaBytes && dept.quotaBytes > 0
                ? Math.min(100, (dept.usedBytes / dept.quotaBytes) * 100)
                : 0;
            return (
              <Link
                key={dept.id}
                href={`/dashboard/departments/${dept.id}`}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 transition-colors hover:border-border-button-hover"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-accent-50 text-accent-600">
                      <RiBuilding2Line className="size-5" aria-hidden />
                    </span>
                    <div>
                      <h2 className="text-headline-medium text-text-primary">
                        {dept.name}
                      </h2>
                      <p className="text-caption-1-regular text-text-tertiary">
                        {dept.adminUser
                          ? `Admin: ${dept.adminUser.name}`
                          : "No admin assigned"}
                      </p>
                    </div>
                  </div>
                  <Chip
                    variant="caption"
                    color={dept.isActive ? "lime" : "yellow"}
                  >
                    {dept.isActive ? "Active" : "Inactive"}
                  </Chip>
                </div>

                <div className="flex items-center gap-3 text-caption-1-medium text-text-secondary">
                  <span>{dept.memberCount} members</span>
                  <span>·</span>
                  <span>{dept.folderCount} folders</span>
                  <span>·</span>
                  <span>{dept.fileCount} files</span>
                </div>

                <Meter
                  label="Storage quota"
                  size="sm"
                  value={pct}
                  tone={pct >= 90 ? "error" : pct >= 75 ? "warning" : "accent"}
                  valueLabel={
                    dept.quotaBytes
                      ? `${formatBytes(dept.usedBytes)} / ${formatBytes(dept.quotaBytes)}`
                      : formatBytes(dept.usedBytes)
                  }
                />
              </Link>
            );
          })}
        </div>
      )}

      <Modal isOpen={createOpen} onOpenChange={setCreateOpen} size="md">
        {({ close }) => (
          <>
            <ModalHeader title="Create department" />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Input
                  label="Department name"
                  value={name}
                  onChange={setName}
                  placeholder="e.g. Engineering"
                  isRequired
                />
                <Textarea
                  label="Description"
                  value={description}
                  onChange={setDescription}
                />
                <Select
                  label="Department administrator"
                  selectedKey={adminUserId}
                  onSelectionChange={(k) => k && setAdminUserId(String(k))}
                  triggerClassName="w-full"
                >
                  <SelectItem id="none" textValue="None">None</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} id={u.id} textValue={u.name}>
                      {u.name} ({u.email})
                    </SelectItem>
                  ))}
                </Select>
                <Input
                  label="Storage quota (GB)"
                  type="number"
                  value={quotaGb}
                  onChange={setQuotaGb}
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button disabled={submitting} onClick={handleCreate}>
                {submitting ? "Creating..." : "Create"}
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
