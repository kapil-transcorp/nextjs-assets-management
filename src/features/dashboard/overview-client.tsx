"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  RiCalendarLine,
  RiFileAddLine,
  RiFolderAddLine,
  RiFolderLine,
  RiGroupLine,
  RiHardDrive2Line,
  RiHistoryLine,
  RiStackLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { StatCards, type Stat } from "@/components/application/dashboard/stat-cards";
import { Chip } from "@/components/base/badges/chip";
import { Button, ButtonLink } from "@/components/base/buttons/button";
import { DateRangePicker } from "@/components/base/date-picker/date-range-picker";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Spinner } from "@/components/base/spinner/spinner";
import { PageHeader } from "@/components/layout/page-header";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import type {
  DashboardOverviewData,
  OverviewRangePreset,
} from "@/features/dashboard/overview-service";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchOverviewRange,
  hydrateOverview,
  WORKSPACE_CACHE_TTL_MS,
} from "@/store/slices/workspace-slice";
import { formatBytes, formatRelativeTime } from "@/utils/format";

const CHART_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
  "var(--color-chart-6)",
];

function ChartTooltipStyle() {
  return {
    contentStyle: {
      backgroundColor: "var(--color-background-primary-default)",
      borderColor: "var(--color-border-button-default)",
      borderRadius: "12px",
      color: "var(--color-text-primary)",
      fontSize: "12px",
    },
  };
}

export function OverviewClient({
  initialData,
}: {
  initialData: DashboardOverviewData;
}) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const overviewByKey = useAppSelector(
    (state) => state.workspace.overviewByKey,
  );
  const [preset, setPreset] = useState<OverviewRangePreset>(initialData.range.preset);
  const [customKey, setCustomKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const activeKey = preset === "custom" && customKey ? customKey : preset;
  const cachedEntry = overviewByKey[activeKey];
  const data = cachedEntry?.data ?? initialData;

  useEffect(() => {
    const initialKey = initialData.range.preset;
    dispatch(hydrateOverview({ key: initialKey, data: initialData }));
  }, [dispatch, initialData]);

  const widgetsRaw = useSyncExternalStore(
    (cb) => {
      const handler = () => cb();
      window.addEventListener("asset-dam:prefs-change", handler);
      window.addEventListener("storage", handler);
      return () => {
        window.removeEventListener("asset-dam:prefs-change", handler);
        window.removeEventListener("storage", handler);
      };
    },
    () => window.localStorage.getItem("asset-dam:overview-widgets") || "",
    () => "",
  );

  const widgets = (() => {
    const defaults = { kpis: true, charts: true, quickActions: true, activity: true };
    if (!widgetsRaw) return defaults;
    try {
      return { ...defaults, ...(JSON.parse(widgetsRaw) as Partial<typeof defaults>) };
    } catch {
      return defaults;
    }
  })();

  async function loadRange(
    nextPreset: OverviewRangePreset,
    from?: string,
    to?: string,
  ) {
    setPreset(nextPreset);
    const key =
      nextPreset === "custom" ? `custom:${from ?? ""}:${to ?? ""}` : nextPreset;
    if (nextPreset === "custom") {
      setCustomKey(key);
    } else {
      setCustomKey(null);
    }

    const existing = overviewByKey[key];
    if (existing && Date.now() - existing.cachedAt < WORKSPACE_CACHE_TTL_MS) {
      return;
    }

    setLoading(true);
    try {
      await dispatch(fetchOverviewRange({ preset: nextPreset, from, to })).unwrap();
    } finally {
      setLoading(false);
    }
  }

  const primaryStats: Stat[] = [
    {
      icon: RiStackLine,
      label: "Total assets",
      value: data.stats.totalAssets.toLocaleString("en-US"),
      delta: `${data.stats.filesUploadedThisMonth} this mo`,
      deltaColor: data.stats.filesUploadedThisMonth > 0 ? "lime" : "neutral",
    },
    {
      icon: RiFolderLine,
      label: "Total folders",
      value: data.stats.totalFolders.toLocaleString("en-US"),
      delta: `${data.recentFolders.length} active`,
      deltaColor: "neutral",
    },
    {
      icon: RiHardDrive2Line,
      label: "Storage used",
      value: formatBytes(data.stats.totalStorageUsedBytes),
      delta: `${data.stats.totalAssets} files`,
      deltaColor: "neutral",
    },
    {
      icon: RiGroupLine,
      label: "Active users",
      value: data.stats.totalUsers.toLocaleString("en-US"),
      delta: data.role,
      deltaColor: "neutral",
    },
  ];

  const secondaryStats: Stat[] = [
    {
      icon: RiCalendarLine,
      label: "Uploaded this month",
      value: data.stats.filesUploadedThisMonth.toLocaleString("en-US"),
      delta: "30d cycle",
      deltaColor: data.stats.filesUploadedThisMonth > 0 ? "lime" : "neutral",
    },
    {
      icon: RiFolderLine,
      label: "Recent folders",
      value: data.recentFolders.length.toLocaleString("en-US"),
      delta: "Active",
      deltaColor: "neutral",
    },
    {
      icon: RiUploadCloud2Line,
      label: "My uploads",
      value: data.stats.myUploadsCount.toLocaleString("en-US"),
      delta: "Owned by you",
      deltaColor: "neutral",
    },
    {
      icon: RiHistoryLine,
      label: "Recent activity",
      value: data.recentActivity.length.toLocaleString("en-US"),
      delta: "Latest events",
      deltaColor: "neutral",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        description="Real-time governance metrics, storage utilization, and recent asset activity."
        badge={
          <Chip variant="caption" color="blue">
            {data.role}
          </Chip>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              aria-label="Date range filter"
              selectedKeys={[preset]}
              onSelectionChange={(keys) => {
                const next = [...(keys as Set<string>)][0] as OverviewRangePreset | undefined;
                if (next && next !== "custom") {
                  void loadRange(next);
                } else if (next === "custom") {
                  setPreset("custom");
                }
              }}
            >
              <SegmentedControlItem id="7d">7d</SegmentedControlItem>
              <SegmentedControlItem id="30d">30d</SegmentedControlItem>
              <SegmentedControlItem id="90d">90d</SegmentedControlItem>
              <SegmentedControlItem id="custom">Custom</SegmentedControlItem>
            </SegmentedControl>

            {preset === "custom" && (
              <DateRangePicker
                aria-label="Custom date range"
                onChange={(range) => {
                  if (range?.start && range?.end) {
                    void loadRange(
                      "custom",
                      range.start.toString(),
                      range.end.toString(),
                    );
                  }
                }}
              />
            )}

            {loading && <Spinner size="sm" />}
          </div>
        }
      />

      {/* Primary & Secondary KPI Rows */}
      {widgets.kpis && (
        <>
          <StatCards variant="plain" stats={primaryStats} />
          <StatCards variant="plain" stats={secondaryStats} />
        </>
      )}

      {/* Quick Actions */}
      {widgets.quickActions && (
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
        <div>
          <h2 className="text-title-3-semibold text-text-primary">
            Quick actions
          </h2>
          <p className="text-body-2-regular text-text-secondary">
            Create structured folders, upload new assets, or inspect your workspace files.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            leadingIcon={RiUploadCloud2Line}
            onClick={() => router.push("/dashboard/assets?upload=1")}
          >
            Upload assets
          </Button>
          <Button
            variant="secondary"
            leadingIcon={RiFolderAddLine}
            onClick={() => router.push("/dashboard/folders?create=1")}
          >
            Create folder
          </Button>
          <ButtonLink
            variant="secondary"
            leadingIcon={RiFileAddLine}
            href="/dashboard/assets"
          >
            Browse repository
          </ButtonLink>
        </div>
      </section>
      )}

      {/* Charts Grid */}
      {widgets.charts && (
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. File Upload Trends */}
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-headline-medium text-text-primary">
                File upload trends
              </h2>
              <p className="text-caption-1-regular text-text-secondary">
                New assets uploaded across the selected window
              </p>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.timeSeries}>
                <defs>
                  <linearGradient id="uploadsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-separator-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} width={32} />
                <Tooltip {...ChartTooltipStyle()} />
                <Area type="monotone" dataKey="uploads" name="Uploads" stroke="var(--color-chart-1-active)" fill="url(#uploadsGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 2. Upload vs Download Comparison */}
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <div>
            <h2 className="text-headline-medium text-text-primary">
              Upload &amp; download comparison
            </h2>
            <p className="text-caption-1-regular text-text-secondary">
              Inbound uploads compared against authorized downloads
            </p>
          </div>
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.timeSeries}>
                <CartesianGrid stroke="var(--color-separator-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} width={32} />
                <Tooltip {...ChartTooltipStyle()} />
                <Bar dataKey="uploads" name="Uploads" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="downloads" name="Downloads" fill="var(--color-chart-4)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 3. Storage Usage Over Time */}
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <div>
            <h2 className="text-headline-medium text-text-primary">
              Storage usage over time
            </h2>
            <p className="text-caption-1-regular text-text-secondary">
              Cumulative footprint (MB) across authorized assets
            </p>
          </div>
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.timeSeries}>
                <CartesianGrid stroke="var(--color-separator-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                <Tooltip {...ChartTooltipStyle()} />
                <Line type="monotone" dataKey="storageMb" name="Storage (MB)" stroke="var(--color-chart-5-active)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 4. User Activity Trends */}
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <div>
            <h2 className="text-headline-medium text-text-primary">
              User activity trends
            </h2>
            <p className="text-caption-1-regular text-text-secondary">
              Previews, downloads, and uploads recorded
            </p>
          </div>
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.timeSeries}>
                <defs>
                  <linearGradient id="actGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-separator-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }} axisLine={false} tickLine={false} width={32} />
                <Tooltip {...ChartTooltipStyle()} />
                <Area type="monotone" dataKey="activities" name="Events" stroke="var(--color-chart-2-active)" fill="url(#actGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 5. Asset Distribution by File Type */}
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <div>
            <h2 className="text-headline-medium text-text-primary">
              Asset distribution by file type
            </h2>
            <p className="text-caption-1-regular text-text-secondary">
              Breakdown across top file extensions
            </p>
          </div>
          {data.fileTypeDistribution.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-body-regular text-text-tertiary">
              Upload files to view file type distribution.
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 items-center gap-4">
              <div className="h-full w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.fileTypeDistribution}
                      dataKey="count"
                      nameKey="category"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {data.fileTypeDistribution.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip {...ChartTooltipStyle()} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {data.fileTypeDistribution.map((item, idx) => (
                  <div key={item.category} className="flex items-center justify-between text-body-2-medium">
                    <span className="flex items-center gap-2 text-text-primary">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      {item.category}
                    </span>
                    <span className="text-text-secondary tabular-nums">
                      {item.count} ({formatBytes(item.sizeBytes)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 6. Frequently Accessed Assets */}
        <section className="flex h-[320px] flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <div>
            <h2 className="text-headline-medium text-text-primary">
              Top accessed files
            </h2>
            <p className="text-caption-1-regular text-text-secondary">
              Most frequently viewed and downloaded assets
            </p>
          </div>
          {data.frequentFiles.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-body-regular text-text-tertiary">
              No asset access activity recorded yet.
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-center gap-2.5 overflow-y-auto">
              {data.frequentFiles.slice(0, 5).map((item) => (
                <Link
                  key={item.id}
                  href={`/dashboard/files/${item.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl bg-background-primary-default px-3 py-2 text-body-2-regular transition-colors hover:bg-background-primary-hover"
                >
                  <span className="truncate text-text-primary">{item.name}</span>
                  <span className="shrink-0 text-text-secondary tabular-nums">
                    {item.accessCount} views
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
      )}

      {/* Operational Lists */}
      {widgets.activity && (
        <>
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recently Uploaded Files */}
        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-title-3-semibold text-text-primary">
              Recently uploaded files
            </h2>
            <Link href="/dashboard/assets" className="text-caption-1-medium text-accent-600 hover:underline">
              View all
            </Link>
          </div>
          {data.recentUploads.length === 0 ? (
            <p className="py-6 text-center text-body-regular text-text-tertiary">
              No files uploaded yet.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.recentUploads.map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/files/${f.id}`}
                  className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-background-secondary-hover"
                >
                  <FileTypeIcon extension={f.extension} size="sm" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body-2-medium text-text-primary">
                      {f.name}
                    </span>
                    <span className="truncate text-caption-1-regular text-text-tertiary">
                      {f.folderName} · {formatBytes(f.sizeBytes)}
                    </span>
                  </div>
                  <span className="shrink-0 text-caption-2-regular text-text-tertiary">
                    {formatRelativeTime(f.createdAt)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recently Accessed Folders */}
        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-title-3-semibold text-text-primary">
              Active folders
            </h2>
            <Link href="/dashboard/folders" className="text-caption-1-medium text-accent-600 hover:underline">
              Browse
            </Link>
          </div>
          {data.recentFolders.length === 0 ? (
            <p className="py-6 text-center text-body-regular text-text-tertiary">
              No folders available.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.recentFolders.map((folder) => (
                <Link
                  key={folder.id}
                  href={`/dashboard/folders/${folder.id}`}
                  className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-background-secondary-hover"
                >
                  <span className="flex size-8 items-center justify-center rounded-lg bg-accent-500/15 text-accent-500">
                    <RiFolderLine className="size-4" aria-hidden />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body-2-medium text-text-primary">
                      {folder.name}
                    </span>
                    <span className="text-caption-1-regular text-text-tertiary">
                      {folder.fileCount} files
                    </span>
                  </div>
                  <span className="shrink-0 text-caption-2-regular text-text-tertiary">
                    {formatRelativeTime(folder.updatedAt)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity & Pending Requests / Notifications */}
        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-title-3-semibold text-text-primary">
              Recent activity
            </h2>
            <Link href="/dashboard/recent" className="text-caption-1-medium text-accent-600 hover:underline">
              History
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="py-6 text-center text-body-regular text-text-tertiary">
              No activity recorded in this window.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-col gap-0.5 rounded-xl bg-background-secondary-default p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-caption-1-semibold text-text-primary">
                      {act.actorName}
                    </span>
                    <span className="shrink-0 text-caption-2-regular text-text-tertiary">
                      {formatRelativeTime(act.createdAt)}
                    </span>
                  </div>
                  <p className="line-clamp-1 text-caption-1-regular text-text-secondary">
                    {act.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Frequently Accessed Files */}
      <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
        <h2 className="text-title-3-semibold text-text-primary">
          Frequently accessed files
        </h2>
        {data.frequentFiles.length === 0 ? (
          <p className="py-4 text-body-regular text-text-tertiary">
            No file access metrics recorded yet.
          </p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {data.frequentFiles.map((file) => (
              <Link
                key={file.id}
                href={`/dashboard/files/${file.id}`}
                className="flex items-center justify-between gap-2 rounded-xl p-2 hover:bg-background-secondary-hover"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <FileTypeIcon extension={file.extension} size="sm" />
                  <span className="truncate text-body-2-medium text-text-primary">
                    {file.name}
                  </span>
                </span>
                <Chip variant="caption" color="soft">
                  {file.accessCount} views
                </Chip>
              </Link>
            ))}
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
