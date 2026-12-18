"use client";

import { useCallback, useEffect, useState } from "react";
import { RiAddLine, RiShieldUserLine } from "@remixicon/react";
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
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";

interface RoleItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  priority: number;
  userCount: number;
  permissionKeys: string[];
}

interface SystemPermission {
  id: string;
  key: string;
  name: string;
  category: string;
}

export function RolesClient() {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [permissions, setPermissions] = useState<SystemPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const loadRoles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/roles");
      if (res.ok) {
        const data = await res.json();
        setRoles(data.roles ?? []);
        setPermissions(data.permissions ?? []);
        if (!selectedRoleId && data.roles?.[0]) {
          setSelectedRoleId(data.roles[0].id);
          setSelectedKeys(new Set(data.roles[0].permissionKeys));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedRoleId]);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const activeRole = roles.find((r) => r.id === selectedRoleId) ?? null;

  async function handleSaveRolePermissions() {
    if (!activeRole) return;
    setSaving(true);
    try {
      const res = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId: activeRole.id,
          permissionKeys: [...selectedKeys],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");
      toast.success("Role permissions updated");
      await loadRoles();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRole() {
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || undefined,
          priority: 20,
          permissionKeys: [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Creation failed.");
      toast.success("Custom role created");
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      await loadRoles();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Roles & Permissions"
        description="Configure system and custom enterprise roles with least-privilege capability mapping."
        actions={
          <Button
            leadingIcon={RiAddLine}
            onClick={() => setCreateOpen(true)}
          >
            Create custom role
          </Button>
        }
      />

      {loading ? (
        <Skeleton className="h-96 w-full rounded-3xl" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <aside className="flex flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
            {roles.map((r) => {
              const selected = r.id === selectedRoleId;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedRoleId(r.id);
                    setSelectedKeys(new Set(r.permissionKeys));
                  }}
                  className={
                    selected
                      ? "flex cursor-pointer flex-col gap-1 rounded-2xl border border-accent-500 bg-accent-500/15 p-3 text-start ring-1 ring-accent-500/40"
                      : "flex cursor-pointer flex-col gap-1 rounded-2xl border border-border-button-default bg-background-secondary-default p-3 text-start hover:bg-background-secondary-hover"
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-body-medium text-text-primary">
                      <RiShieldUserLine className="size-4 text-accent-600" aria-hidden />
                      {r.name}
                    </span>
                    <Chip variant="caption" color="soft">
                      {r.userCount} users
                    </Chip>
                  </div>
                  <p className="text-caption-1-regular text-text-secondary">
                    {r.description || "Custom enterprise role"}
                  </p>
                </button>
              );
            })}
          </aside>

          {activeRole && (
            <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator-border pb-4">
                <div>
                  <h2 className="text-title-2-medium text-text-primary">
                    {activeRole.name} capabilities
                  </h2>
                  <p className="text-body-2-regular text-text-secondary">
                    {activeRole.slug === "super-admin"
                      ? "Super Admin retains unrestricted system access and cannot be reduced."
                      : "Select system-level permissions granted to members of this role."}
                  </p>
                </div>
                {activeRole.slug !== "super-admin" && (
                  <Button disabled={saving} onClick={handleSaveRolePermissions}>
                    {saving ? "Saving..." : "Save permissions"}
                  </Button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {permissions.map((perm) => {
                  const isSuper = activeRole.slug === "super-admin";
                  return (
                    <div
                      key={perm.id}
                      className="flex items-center justify-between rounded-2xl border border-border-button-default bg-background-secondary-default p-3"
                    >
                      <Checkbox
                        isDisabled={isSuper}
                        isSelected={isSuper || selectedKeys.has(perm.key)}
                        onChange={(checked) => {
                          setSelectedKeys((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(perm.key);
                            else next.delete(perm.key);
                            return next;
                          });
                        }}
                      >
                        <span>
                          <span className="block text-body-2-medium text-text-primary">
                            {perm.name}
                          </span>
                          <span className="block text-caption-1-regular text-text-tertiary">
                            {perm.category} · {perm.key}
                          </span>
                        </span>
                      </Checkbox>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      <Modal isOpen={createOpen} onOpenChange={setCreateOpen} size="sm">
        {({ close }) => (
          <>
            <ModalHeader title="Create custom role" />
            <ModalBody>
              <div className="flex flex-col gap-4">
                <Input
                  label="Role name"
                  value={newName}
                  onChange={setNewName}
                  placeholder="e.g. Compliance Auditor"
                  isRequired
                />
                <Textarea
                  label="Description"
                  value={newDesc}
                  onChange={setNewDesc}
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button disabled={saving} onClick={handleCreateRole}>
                Create role
              </Button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
