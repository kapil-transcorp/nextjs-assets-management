"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  RiDeleteBinLine,
  RiFileHistoryLine,
  RiHardDrive2Line,
  RiServerLine,
} from "@remixicon/react";
import { StatCards, type Stat } from "@/components/application/dashboard/stat-cards";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Meter } from "@/components/base/meter/meter";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes } from "@/utils/format";

interface StorageOverview {
  summary: {
    quotaBytes: number;
    usedBytes: number;
    availableBytes: number;
    usagePct: number;
    activeBytes: number;
    versionHistoryBytes: number;
    trashBytes: number;
    trashCount: number;
    versionCount: number;
  };
  departmentUsage: {
    id: string;
    name: string;
    usedBytes: number;
    quotaBytes: number | null;
  }[];
  userUsage: {
    id: string;
    name: string;
    email: string;
    sizeBytes: number;
    fileCount: number;
  }[];
  fileTypeDistribution: {
    extension: string;
    sizeBytes: number;
    count: number;
  }[];
  largestFiles: {
    id: string;
    name: string;
    extension: string;
    sizeBytes: number;
    ownerName: string;
    departmentName: string;
    folderName: string;
  }[];
  providers: {
    id: string;
    name: string;
    type: string;
    isDefault: boolean;
    isActive: boolean;
  }[];
}

export function StorageClient({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<StorageOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [quotaGb, setQuotaGb] = useState("100");
  const [saving, setSaving] = useState(false);

  const loadStorage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/storage");
      if (res.ok) {
        const d: StorageOverview = await res.json();
        setData(d);
        setQuotaGb(
          String(
            Math.max(1, Math.round(d.summary.quotaBytes / (1024 * 1024 * 1024))),
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  async function handleUpdateQuota() {
    setSaving(true);
    try {
      const res = await fetch("/api/storage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgQuotaGb: Number(quotaGb) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Update failed.");
      toast.success("Organization quota updated");
      await loadStorage();
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  if (loading || !data) {
    return <Skeleton className="h-96 w-full rounded-3xl" />;
  }

  const stats: Stat[] = [
    {
      icon: RiHardDrive2Line,
      label: "Total used storage",
      value: formatBytes(data.summary.usedBytes),
      delta: `${data.summary.usagePct}% of quota`,
      deltaColor: data.summary.usagePct > 85 ? "rose" : "lime",
    },
    {
      icon: RiServerLine,
      label: "Available capacity",
      value: formatBytes(data.summary.availableBytes),
      delta: formatBytes(data.summary.quotaBytes),
      deltaColor: "neutral",
    },
    {
      icon: RiFileHistoryLine,
      label: "Version history storage",
      value: formatBytes(data.summary.versionHistoryBytes),
      delta: `${data.summary.versionCount} versions`,
      deltaColor: "neutral",
    },
    {
      icon: RiDeleteBinLine,
      label: "Trash footprint",
      value: formatBytes(data.summary.trashBytes),
      delta: `${data.summary.trashCount} deleted`,
      deltaColor: "neutral",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Storage Management"
        description="Monitor organization, department, and user storage consumption, version archives, and active storage providers."
      />

      <StatCards variant="plain" stats={stats} />

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 lg:col-span-2">
          <h2 className="text-title-3-semibold text-text-primary">
            Organization capacity &amp; providers
          </h2>
          <Meter
            label="Total storage utilization"
            value={data.summary.usagePct}
            tone={
              data.summary.usagePct >= 90
                ? "error"
                : data.summary.usagePct >= 75
                  ? "warning"
                  : "accent"
            }
            valueLabel={`${formatBytes(data.summary.usedBytes)} / ${formatBytes(data.summary.quotaBytes)}`}
          />

          <div className="flex flex-wrap gap-3 pt-2">
            {data.providers.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-2.5 rounded-2xl border border-border-button-default bg-background-secondary-default px-4 py-2.5"
              >
                <RiServerLine className="size-4 text-accent-600" aria-hidden />
                <span className="text-body-2-medium text-text-primary">
                  {p.name}
                </span>
                <Chip variant="caption" color={p.isDefault ? "lime" : "soft"}>
                  {p.type} {p.isDefault ? "· Active" : ""}
                </Chip>
              </div>
            ))}
          </div>
        </section>

        {canManage && (
          <section className="flex flex-col justify-between gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
            <div>
              <h2 className="text-title-3-semibold text-text-primary">
                Organization quota
              </h2>
              <p className="text-body-2-regular text-text-secondary">
                Adjust maximum storage capacity across all departments.
              </p>
            </div>
            <Input
              label="Quota limit (GB)"
              type="number"
              value={quotaGb}
              onChange={setQuotaGb}
            />
            <Button disabled={saving} onClick={handleUpdateQuota}>
              {saving ? "Saving..." : "Update quota"}
            </Button>
          </section>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <h2 className="text-headline-medium text-text-primary">
            Department storage usage
          </h2>
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.departmentUsage}>
                <CartesianGrid stroke="var(--color-separator-border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatBytes(Number(v))} tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(v) => formatBytes(Number(v))}
                  contentStyle={{
                    backgroundColor: "var(--color-background-primary-default)",
                    borderColor: "var(--color-border-button-default)",
                    borderRadius: "12px",
                  }}
                />
                <Bar dataKey="usedBytes" name="Used" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <h2 className="text-headline-medium text-text-primary">
            Storage by file format
          </h2>
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.fileTypeDistribution}>
                <CartesianGrid stroke="var(--color-separator-border)" vertical={false} />
                <XAxis dataKey="extension" tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatBytes(Number(v))} tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(v) => formatBytes(Number(v))}
                  contentStyle={{
                    backgroundColor: "var(--color-background-primary-default)",
                    borderColor: "var(--color-border-button-default)",
                    borderRadius: "12px",
                  }}
                />
                <Bar dataKey="sizeBytes" name="Size" fill="var(--color-chart-5)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <h2 className="text-title-3-semibold text-text-primary">Largest files</h2>
          {data.largestFiles.length === 0 ? (
            <p className="py-4 text-body-regular text-text-tertiary">No files uploaded yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.largestFiles.map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/files/${f.id}`}
                  className="flex items-center justify-between rounded-xl p-2 hover:bg-background-secondary-hover"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <FileTypeIcon extension={f.extension} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-body-2-medium text-text-primary">
                        {f.name}
                      </span>
                      <span className="block text-caption-1-regular text-text-tertiary">
                        {f.departmentName} · {f.ownerName}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-body-2-medium tabular-nums text-text-primary">
                    {formatBytes(f.sizeBytes)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <h2 className="text-title-3-semibold text-text-primary">Top users by storage</h2>
          {data.userUsage.length === 0 ? (
            <p className="py-4 text-body-regular text-text-tertiary">No user consumption recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.userUsage.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between rounded-xl bg-background-secondary-default p-3"
                >
                  <div>
                    <p className="text-body-2-medium text-text-primary">{u.name}</p>
                    <p className="text-caption-1-regular text-text-tertiary">
                      {u.email} · {u.fileCount} files
                    </p>
                  </div>
                  <span className="text-body-2-medium tabular-nums text-text-primary">
                    {formatBytes(u.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
