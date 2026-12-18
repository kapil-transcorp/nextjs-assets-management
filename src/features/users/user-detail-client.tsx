"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RiArrowLeftLine,
  RiDeleteBinLine,
  RiLockPasswordLine,
  RiShieldKeyholeLine,
} from "@remixicon/react";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip } from "@/components/base/badges/chip";
import { Button, ButtonLink } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { AlertDialog } from "@/components/base/modal/modal";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Switch } from "@/components/base/switch/switch";
import { Tab, TabList, TabPanel, Tabs } from "@/components/base/tabs/tabs";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { formatDate } from "@/utils/format";

interface UserDetail {
  id: string;
  name: string;
  email: string;
  designation: string | null;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: { id: string; name: string }[];
  activity: {
    id: string;
    action: string;
    description: string;
    status: string;
    createdAt: string;
  }[];
}

export function UserDetailClient({
  userId,
  roles,
  departments: _departments,
  canManage,
}: {
  userId: string;
  roles: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  canManage: boolean;
}) {
  void _departments;
  const router = useRouter();
  const [user, setUser] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [roleId, setRoleId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadUser = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/users/${userId}`);
      if (!res.ok) {
        toast.error("Unable to load user");
        router.push("/dashboard/users");
        return;
      }
      const data = await res.json();
      const u: UserDetail = data.user;
      setUser(u);
      setName(u.name);
      setDesignation(u.designation ?? "");
      setIsActive(u.isActive);
      setRoleId(u.roles[0]?.id ?? "");
    } finally {
      setLoading(false);
    }
  }, [userId, router]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          designation: designation || null,
          isActive,
          ...(roleId ? { roleId } : {}),
          ...(newPassword ? { newPassword } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");
      toast.success("User profile updated");
      setNewPassword("");
      await loadUser();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function handleRevokeSessions() {
    const res = await fetch(`/api/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revokeSessions: true }),
    });
    if (res.ok) {
      toast.success("Active sessions revoked");
    } else {
      const d = await res.json();
      toast.error("Failed", { description: d.error });
    }
  }

  if (loading || !user) {
    return <Skeleton className="h-96 w-full rounded-3xl" />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={user.name}
        description={`${user.email} · Joined ${formatDate(user.createdAt)}`}
        badge={
          <Chip variant="caption" color={user.isActive ? "lime" : "yellow"}>
            {user.isActive ? "Active" : "Deactivated"}
          </Chip>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink
              variant="secondary"
              size="small"
              href="/dashboard/users"
              leadingIcon={RiArrowLeftLine}
            >
              All users
            </ButtonLink>
            {canManage && (
              <>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiShieldKeyholeLine}
                  onClick={handleRevokeSessions}
                >
                  Revoke sessions
                </Button>
                <Button
                  variant="danger"
                  size="small"
                  leadingIcon={RiDeleteBinLine}
                  onClick={() => setDeleteOpen(true)}
                >
                  Remove user
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* Summary Card */}
        <aside className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
          <div className="flex items-center gap-3">
            <Avatar
              size="lg"
              initials={user.name[0]?.toUpperCase() || "U"}
              color="blue"
            />
            <div className="min-w-0">
              <p className="truncate text-headline-medium text-text-primary">
                {user.name}
              </p>
              <p className="truncate text-body-2-regular text-text-secondary">
                {user.designation || "Workspace member"}
              </p>
            </div>
          </div>

          <dl className="flex flex-col gap-2.5 border-t border-separator-border pt-4 text-body-2-regular">
            <div className="flex justify-between">
              <dt className="text-text-tertiary">2FA Status</dt>
              <dd>
                <Chip
                  variant="caption"
                  color={user.twoFactorEnabled ? "lime" : "soft"}
                >
                  {user.twoFactorEnabled ? "Enabled" : "Not enabled"}
                </Chip>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-tertiary">Last login</dt>
              <dd className="text-text-primary">
                {formatDate(user.lastLoginAt, { includeTime: true })}
              </dd>
            </div>
          </dl>
        </aside>

        {/* Tabs */}
        <section className="rounded-3xl border border-border-button-default bg-background-primary-default p-6">
          <Tabs defaultSelectedKey="profile">
            <TabList aria-label="User management tabs" className="mb-5">
              <Tab id="profile">Profile &amp; Role</Tab>
              <Tab id="activity">Activity ({user.activity.length})</Tab>
            </TabList>

            <TabPanel id="profile">
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label="Full name" value={name} onChange={setName} isDisabled={!canManage} />
                  <Input label="Designation" value={designation} onChange={setDesignation} isDisabled={!canManage} />
                </div>

                {roles.length > 0 && (
                  <Select
                    label="Assigned role"
                    selectedKey={roleId}
                    onSelectionChange={(k) => k && setRoleId(String(k))}
                    isDisabled={!canManage}
                    triggerClassName="w-full"
                  >
                    {roles.map((r) => (
                      <SelectItem key={r.id} id={r.id} textValue={r.name}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </Select>
                )}

                {canManage && (
                  <>
                    <div className="flex items-center justify-between rounded-2xl border border-border-button-default bg-background-secondary-default p-3.5">
                      <div>
                        <p className="text-body-medium text-text-primary">
                          Account active
                        </p>
                        <p className="text-caption-1-regular text-text-secondary">
                          Deactivating immediately blocks sign-in and revokes active sessions.
                        </p>
                      </div>
                      <Switch
                        aria-label="Account active"
                        isSelected={isActive}
                        onChange={setIsActive}
                      />
                    </div>

                    <Input
                      label="Reset password (optional)"
                      type="password"
                      value={newPassword}
                      onChange={setNewPassword}
                      leadingIcon={RiLockPasswordLine}
                      placeholder="Leave blank to keep current password"
                    />

                    <div className="flex justify-end pt-2">
                      <Button disabled={saving} onClick={handleSave}>
                        {saving ? "Saving..." : "Save changes"}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </TabPanel>

            <TabPanel id="activity">
              {user.activity.length === 0 ? (
                <p className="py-6 text-body-regular text-text-secondary">
                  No audit events recorded for this user yet.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {user.activity.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-background-secondary-default p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-body-2-medium text-text-primary">
                          {a.description}
                        </p>
                        <p className="text-caption-1-regular text-text-tertiary">
                          {a.action} · {formatDate(a.createdAt, { includeTime: true })}
                        </p>
                      </div>
                      <Chip
                        variant="caption"
                        color={a.status === "SUCCESS" ? "lime" : "rose"}
                      >
                        {a.status}
                      </Chip>
                    </div>
                  ))}
                </div>
              )}
            </TabPanel>
          </Tabs>
        </section>
      </div>

      <AlertDialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Remove user account?"
        description={`"${user.name}" will be deactivated and unable to sign in.`}
        confirmLabel="Remove user"
        onConfirm={async () => {
          const res = await fetch(`/api/users/${userId}`, {
            method: "DELETE",
          });
          if (!res.ok) {
            const d = await res.json();
            toast.error("Cannot remove user", { description: d.error });
            throw new Error(d.error);
          }
          toast.success("User removed");
          router.push("/dashboard/users");
        }}
      />
    </div>
  );
}
