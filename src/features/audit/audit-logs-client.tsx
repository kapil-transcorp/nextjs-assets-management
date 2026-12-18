"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RiDownload2Line,
  RiHistoryLine,
  RiRefreshLine,
  RiSearchLine,
  RiShieldCheckLine,
} from "@remixicon/react";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Pagination } from "@/components/base/pagination/pagination";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate } from "@/utils/format";

interface AuditLogEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  description: string;
  ipAddress: string | null;
  userAgent: string | null;
  status: "SUCCESS" | "FAILURE" | "DENIED";
  actor: { id: string; name: string; email: string } | null;
  createdAt: string;
}

const STATUS_COLORS: Record<AuditLogEntry["status"], ChipColor> = {
  SUCCESS: "lime",
  FAILURE: "orange",
  DENIED: "rose",
};

function parseUserAgent(ua: string | null): string {
  if (!ua) return "System";
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
      ? "Chrome"
      : ua.includes("Firefox/")
        ? "Firefox"
        : ua.includes("Safari/")
          ? "Safari"
          : ua.includes("Postman")
            ? "Postman"
            : "Client";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac OS") || ua.includes("Macintosh")
      ? "macOS"
      : ua.includes("Android")
        ? "Android"
        : ua.includes("iPhone") || ua.includes("iPad")
          ? "iOS"
          : ua.includes("Linux")
            ? "Linux"
            : "Unknown OS";
  return `${browser} · ${os}`;
}

const ACTION_FILTERS = [
  { id: "all", label: "All Actions" },
  { id: "LOGIN", label: "Authentication & Logins" },
  { id: "FILE_UPLOAD", label: "File Uploads" },
  { id: "FILE_DOWNLOAD", label: "File Downloads" },
  { id: "FILE_PREVIEW", label: "File Previews" },
  { id: "FILE_DELETE", label: "File Deletions" },
  { id: "FOLDER_", label: "Folder Actions" },
  { id: "PERMISSION_", label: "Permission Changes" },
  { id: "ROLE_", label: "Role Changes" },
  { id: "SHARE_", label: "Sharing & Links" },
  { id: "USER_", label: "User Management" },
  { id: "SETTINGS_", label: "Settings Changes" },
];

export function AuditLogsClient() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: "25",
      });
      if (debouncedSearch) qs.set("search", debouncedSearch);
      if (actionFilter !== "all") qs.set("action", actionFilter);
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);

      const res = await fetch(`/api/audit-logs?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Failed to load activity logs.");
      }
      const data = await res.json();
      setLogs(data.logs ?? []);
      setTotal(data.pagination?.total ?? 0);
      setTotalPages(data.pagination?.totalPages ?? 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load activity logs.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, actionFilter, statusFilter, fromDate, toDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleExportCsv = () => {
    const qs = new URLSearchParams({ format: "csv" });
    if (debouncedSearch) qs.set("search", debouncedSearch);
    if (actionFilter !== "all") qs.set("action", actionFilter);
    if (statusFilter !== "all") qs.set("status", statusFilter);
    if (fromDate) qs.set("from", fromDate);
    if (toDate) qs.set("to", toDate);
    const anchor = document.createElement("a");
    anchor.href = `/api/audit-logs?${qs.toString()}`;
    anchor.download = "audit-logs.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Activity & Audit Logs"
        description="Immutable security and operational audit trail across users, permissions, assets, and configuration."
        badge={
          <Chip variant="caption" color="soft">
            {total.toLocaleString()} events
          </Chip>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiRefreshLine}
              onClick={() => void loadLogs()}
              disabled={loading}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="small"
              leadingIcon={RiDownload2Line}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-end gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
        <div className="min-w-60 flex-1">
          <Input
            label="Search events"
            placeholder="Actor name, email, action, or description..."
            leadingIcon={RiSearchLine}
            value={search}
            onChange={(v) => setSearch(v)}
          />
        </div>

        <div className="w-56">
          <Select
            label="Action Category"
            selectedKey={actionFilter}
            onSelectionChange={(k) => {
              setActionFilter(String(k));
              setPage(1);
            }}
          >
            {ACTION_FILTERS.map((item) => (
              <SelectItem key={item.id} id={item.id} textValue={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </Select>
        </div>

        <div className="w-40">
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(v) => {
              setFromDate(v);
              setPage(1);
            }}
          />
        </div>

        <div className="w-40">
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(v) => {
              setToDate(v);
              setPage(1);
            }}
          />
        </div>

        <div className="w-44">
          <Select
            label="Result Status"
            selectedKey={statusFilter}
            onSelectionChange={(k) => {
              setStatusFilter(String(k));
              setPage(1);
            }}
          >
            <SelectItem key="all" id="all" textValue="All Statuses">
              All Statuses
            </SelectItem>
            <SelectItem key="SUCCESS" id="SUCCESS" textValue="Success">
              Success
            </SelectItem>
            <SelectItem key="FAILURE" id="FAILURE" textValue="Failure">
              Failure
            </SelectItem>
            <SelectItem key="DENIED" id="DENIED" textValue="Denied">
              Denied
            </SelectItem>
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default">
        {loading ? (
          <div className="flex flex-col gap-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8">
            <EmptyState
              icon={RiShieldCheckLine}
              title="Unable to load audit logs"
              description={error}
              action={
                <Button variant="secondary" size="small" onClick={() => void loadLogs()}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={RiHistoryLine}
              title="No matching audit events"
              description="Adjust your search query or filters to see recorded activity."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start">
              <thead>
                <tr className="border-b border-border-table bg-background-secondary-default text-caption-1-semibold text-text-secondary">
                  <th className="px-4 py-3 text-start">Timestamp</th>
                  <th className="px-4 py-3 text-start">Actor</th>
                  <th className="px-4 py-3 text-start">Action</th>
                  <th className="px-4 py-3 text-start">Resource</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-start">IP Address</th>
                  <th className="px-4 py-3 text-start">Client</th>
                  <th className="px-4 py-3 text-start">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-table text-body-regular">
                {logs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="transition-colors hover:bg-background-secondary-hover"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-caption-1-medium text-text-secondary">
                      {formatDate(entry.createdAt, { includeTime: true })}
                    </td>
                    <td className="px-4 py-3">
                      {entry.actor ? (
                        <div className="flex flex-col">
                          <span className="text-body-medium text-text-primary">
                            {entry.actor.name}
                          </span>
                          <span className="text-caption-1-regular text-text-tertiary">
                            <bdi>{entry.actor.email}</bdi>
                          </span>
                        </div>
                      ) : (
                        <span className="text-text-tertiary">System</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="rounded-md bg-background-secondary-default px-2 py-0.5 font-mono text-caption-1-medium text-text-primary">
                        <bdi>{entry.action}</bdi>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-caption-1-medium text-text-secondary">
                      {entry.resourceType}
                      {entry.resourceId ? (
                        <span className="ms-1 font-mono text-text-tertiary">
                          ({entry.resourceId.slice(0, 8)})
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Chip variant="subtle" color={STATUS_COLORS[entry.status]}>
                        {entry.status}
                      </Chip>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-caption-1-regular text-text-tertiary">
                      <bdi>{entry.ipAddress ?? "—"}</bdi>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Chip variant="caption" color="soft">
                        {parseUserAgent(entry.userAgent)}
                      </Chip>
                    </td>
                    <td className="max-w-md px-4 py-3 text-text-secondary">
                      {entry.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex justify-center">
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
