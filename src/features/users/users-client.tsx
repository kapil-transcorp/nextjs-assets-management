"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RiCheckLine,
  RiEditLine,
  RiMailSendLine,
  RiShieldUserLine,
  RiUserAddLine,
  RiUserUnfollowLine,
} from "@remixicon/react";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip } from "@/components/base/badges/chip";
import { StatusDot } from "@/components/base/badges/status-dot";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Pagination } from "@/components/base/pagination/pagination";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/base/table/table";
import { Tab, TabList, TabPanel, Tabs } from "@/components/base/tabs/tabs";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate } from "@/utils/format";

interface UserRow {
  id: string;
  name: string;
  email: string;
  employeeId: string | null;
  designation: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  deletedAt?: string | null;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: { id: string; name: string; slug: string }[];
  departments: { id: string; name: string; isDeptAdmin: boolean }[];
}

interface InvitationRow {
  id: string;
  email: string;
  name: string | null;
  roleName: string;
  departmentName: string | null;
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
}

export function UsersClient({
  roles,
  departments: _departments,
  canManage,
}: {
  roles: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  canManage: boolean;
}) {
  void _departments;
  const router = useRouter();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: "15",
        status: statusFilter,
      });
      if (search.trim()) qs.set("search", search.trim());
      if (roleFilter !== "all") qs.set("roleId", roleFilter);

      const res = await fetch(`/api/users?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users ?? []);
        setInvitations(data.invitations ?? []);
        setTotalPages(data.pagination?.totalPages ?? 1);
        setTotal(data.pagination?.total ?? 0);
        setSelectedIds(new Set());
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadUsers(), 150);
    return () => window.clearTimeout(t);
  }, [loadUsers]);

  async function bulkToggleActive(activate: boolean) {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    let ok = 0;
    for (const id of ids) {
      const res = await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: activate }),
      });
      if (res.ok) ok += 1;
      else {
        const d = await res.json();
        toast.error("Action blocked", { description: d.error });
      }
    }
    if (ok > 0) {
      toast.success(
        `${activate ? "Activated" : "Deactivated"} ${ok} user(s)`,
      );
      await loadUsers();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Users"
        description="Manage workspace accounts, role assignments, and pending invitations."
        badge={
          <Chip variant="caption" color="soft">
            {total} members
          </Chip>
        }
        actions={
          canManage ? (
            <Button
              leadingIcon={RiUserAddLine}
              onClick={() => router.push("/dashboard/users/create")}
            >
              Invite or create user
            </Button>
          ) : undefined
        }
      />

      <Tabs defaultSelectedKey="users">
        <TabList aria-label="User sections" className="mb-4">
          <Tab id="users">All users ({total})</Tab>
          <Tab id="invitations">
            Pending invitations ({invitations.length})
          </Tab>
        </TabList>

        <TabPanel id="users">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <SearchField
                  aria-label="Search users"
                  placeholder="Search name or email..."
                  value={search}
                  onChange={(v) => {
                    setSearch(v);
                    setPage(1);
                  }}
                  className="w-full sm:w-64"
                />
                <Select
                  aria-label="Filter by role"
                  selectedKey={roleFilter}
                  onSelectionChange={(k) => {
                    if (k) {
                      setRoleFilter(String(k));
                      setPage(1);
                    }
                  }}
                >
                  <SelectItem id="all" textValue="All roles">All roles</SelectItem>
                  {roles.map((r) => (
                    <SelectItem key={r.id} id={r.id} textValue={r.name}>
                      {r.name}
                    </SelectItem>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by status"
                  selectedKey={statusFilter}
                  onSelectionChange={(k) => {
                    if (k) {
                      setStatusFilter(String(k));
                      setPage(1);
                    }
                  }}
                >
                  <SelectItem id="all" textValue="All statuses">All statuses</SelectItem>
                  <SelectItem id="active" textValue="Active">Active</SelectItem>
                  <SelectItem id="inactive" textValue="Inactive">Inactive</SelectItem>
                  <SelectItem id="deleted" textValue="Deleted">Deleted</SelectItem>
                </Select>
              </div>

              {canManage && selectedIds.size > 0 && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiCheckLine}
                    onClick={() => bulkToggleActive(true)}
                  >
                    Activate ({selectedIds.size})
                  </Button>
                  <Button
                    variant="danger"
                    size="small"
                    leadingIcon={RiUserUnfollowLine}
                    onClick={() => bulkToggleActive(false)}
                  >
                    Deactivate
                  </Button>
                </div>
              )}
            </div>

            {!loading && users.length === 0 ? (
              <EmptyState
                icon={RiShieldUserLine}
                title="No users match your filters"
                description="Adjust your search or invite a new member to this workspace."
              />
            ) : (
              <section className="flex flex-col rounded-2xl border border-border-table bg-background-primary-default pt-1">
                <Table aria-label="Workspace users" selectionMode="none" className="min-w-[820px]">
                  <TableHeader>
                    <TableColumn id="name" isRowHeader>
                      <div className="flex items-center gap-2.5">
                        <Checkbox
                          slot={null}
                          aria-label="Select all users"
                          isSelected={
                            users.length > 0 &&
                            users.every((u) => selectedIds.has(u.id))
                          }
                          onChange={(checked) =>
                            setSelectedIds(
                              checked ? new Set(users.map((u) => u.id)) : new Set(),
                            )
                          }
                        />
                        <span>User</span>
                      </div>
                    </TableColumn>
                    <TableColumn id="role">Role</TableColumn>
                    <TableColumn id="status">Status</TableColumn>
                    <TableColumn id="lastLogin">Last login</TableColumn>
                    <TableColumn id="actions" className="text-end">
                      Actions
                    </TableColumn>
                  </TableHeader>
                  <TableBody>
                    {loading
                      ? Array.from({ length: 5 }).map((_, i) => (
                          <TableRow key={`sk-${i}`} id={`sk-${i}`}>
                            <TableCell><Skeleton shape="text" className="h-4 w-44" /></TableCell>
                            <TableCell><Skeleton shape="text" className="h-4 w-20" /></TableCell>
                            <TableCell><Skeleton shape="text" className="h-4 w-16" /></TableCell>
                            <TableCell><Skeleton shape="text" className="h-4 w-20" /></TableCell>
                            <TableCell><Skeleton shape="text" className="ms-auto h-4 w-16" /></TableCell>
                          </TableRow>
                        ))
                      : users.map((u) => (
                          <TableRow key={u.id} id={u.id}>
                            <TableCell>
                              <div className="flex items-center gap-2.5">
                                <Checkbox
                                  slot={null}
                                  aria-label={`Select ${u.name}`}
                                  isSelected={selectedIds.has(u.id)}
                                  onChange={(c) => {
                                    setSelectedIds((prev) => {
                                      const n = new Set(prev);
                                      if (c) n.add(u.id);
                                      else n.delete(u.id);
                                      return n;
                                    });
                                  }}
                                />
                                <Link
                                  href={`/dashboard/users/${u.id}`}
                                  className="flex items-center gap-2.5 hover:text-accent-600"
                                >
                                  <Avatar
                                    size="sm"
                                    src={u.avatarUrl ?? undefined}
                                    initials={u.name[0]?.toUpperCase() || "U"}
                                    color="blue"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-body-2-medium text-text-primary">
                                      {u.name}
                                    </p>
                                    <p className="truncate text-caption-1-regular text-text-tertiary">
                                      {u.email}
                                    </p>
                                  </div>
                                </Link>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {u.roles.map((r) => (
                                  <Chip key={r.id} variant="caption" color="blue">
                                    {r.name}
                                  </Chip>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell>
                              {u.deletedAt ? (
                                <Chip variant="caption" color="rose">
                                  Deleted
                                </Chip>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-caption-1-medium">
                                  <StatusDot
                                    color={u.isActive ? "green" : "yellow"}
                                  />
                                  {u.isActive ? "Active" : "Inactive"}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-text-secondary">
                              {formatDate(u.lastLoginAt)}
                            </TableCell>
                            <TableCell className="text-end">
                              <div className="inline-flex items-center gap-1.5">
                                {u.deletedAt && canManage && (
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    onClick={async () => {
                                      const res = await fetch(`/api/users/${u.id}`, {
                                        method: "PATCH",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({ restore: true }),
                                      });
                                      if (res.ok) {
                                        toast.success(`Restored ${u.name}`);
                                        await loadUsers();
                                      } else {
                                        toast.error("Failed to restore user");
                                      }
                                    }}
                                  >
                                    Restore
                                  </Button>
                                )}
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  leadingIcon={RiEditLine}
                                  onClick={() => router.push(`/dashboard/users/${u.id}`)}
                                >
                                  Manage
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                  </TableBody>
                </Table>
              </section>
            )}

            {totalPages > 1 && (
              <div className="flex justify-center">
                <Pagination page={page} totalPages={totalPages} onChange={setPage} />
              </div>
            )}
          </div>
        </TabPanel>

        <TabPanel id="invitations">
          {invitations.length === 0 ? (
            <EmptyState
              icon={RiMailSendLine}
              title="No pending invitations"
              description="Invitations sent to new team members will appear here until accepted or expired."
            />
          ) : (
            <div className="overflow-x-auto rounded-3xl border border-border-button-default bg-background-primary-default">
              <table className="bui-table">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Invited by</th>
                    <th>Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td className="text-text-primary">{inv.email}</td>
                      <td>{inv.name || "—"}</td>
                      <td><Chip variant="caption" color="blue">{inv.roleName}</Chip></td>
                      <td>{inv.invitedByName}</td>
                      <td>{formatDate(inv.expiresAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabPanel>
      </Tabs>
    </div>
  );
}
