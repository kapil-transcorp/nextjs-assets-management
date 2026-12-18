"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RiBarChartBoxLine,
  RiDownload2Line,
  RiFileExcel2Line,
  RiFilePdf2Line,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Input } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DEFAULT_ALLOWED_EXTENSIONS } from "@/config/constants";

const REPORT_TYPES = [
  { id: "asset-inventory", label: "Asset Inventory Report" },
  { id: "file-uploads", label: "File Upload Report" },
  { id: "file-downloads", label: "File Download Report" },
  { id: "user-activity", label: "User Activity Report" },
  { id: "deleted-assets", label: "Deleted Assets Report" },
  { id: "security-audit", label: "Security Audit Report" },
];

export function ReportsClient({
  departments: _departments,
  users,
}: {
  departments: { id: string; name: string }[];
  users: { id: string; name: string }[];
}) {
  void _departments;
  const [reportType, setReportType] = useState("asset-inventory");
  const departmentId = "all";
  const [userId, setUserId] = useState("all");
  const [extension, setExtension] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [title, setTitle] = useState("Asset Inventory Report");
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [loading, setLoading] = useState(true);

  const buildQuery = useCallback(
    (format = "json") => {
      const qs = new URLSearchParams({ type: reportType, format });
      if (departmentId !== "all") qs.set("departmentId", departmentId);
      if (userId !== "all") qs.set("userId", userId);
      if (extension !== "all") qs.set("extension", extension);
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
      return qs.toString();
    },
    [reportType, departmentId, userId, extension, fromDate, toDate],
  );

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/reports?${buildQuery("json")}`);
      if (res.ok) {
        const data = await res.json();
        setTitle(data.title);
        setColumns(data.columns ?? []);
        setRows(data.rows ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reports & Analytics"
        description="Generate permission-scoped governance reports and export to CSV, Excel, or PDF."
        badge={<Chip variant="caption" color="soft">{rows.length} rows</Chip>}
        actions={
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/reports?${buildQuery("csv")}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-button-default bg-background-primary-default px-3 text-body-2-medium text-text-primary hover:bg-background-primary-hover"
            >
              <RiDownload2Line className="size-4" aria-hidden />
              CSV
            </a>
            <a
              href={`/api/reports?${buildQuery("xlsx")}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-button-default bg-background-primary-default px-3 text-body-2-medium text-text-primary hover:bg-background-primary-hover"
            >
              <RiFileExcel2Line className="size-4" aria-hidden />
              Excel
            </a>
            <a
              href={`/api/reports?${buildQuery("pdf")}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-button-default bg-background-primary-default px-3 text-body-2-medium text-text-primary hover:bg-background-primary-hover"
            >
              <RiFilePdf2Line className="size-4" aria-hidden />
              PDF
            </a>
          </div>
        }
      />

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 sm:grid-cols-2 lg:grid-cols-6">
        <Select
          label="Report type"
          selectedKey={reportType}
          onSelectionChange={(k) => k && setReportType(String(k))}
          triggerClassName="w-full"
          className="lg:col-span-2"
        >
          {REPORT_TYPES.map((rt) => (
            <SelectItem key={rt.id} id={rt.id} textValue={rt.label}>
              {rt.label}
            </SelectItem>
          ))}
        </Select>

        <Select
          label="User"
          selectedKey={userId}
          onSelectionChange={(k) => k && setUserId(String(k))}
          triggerClassName="w-full"
        >
          <SelectItem id="all" textValue="All">All</SelectItem>
          {users.map((u) => (
            <SelectItem key={u.id} id={u.id} textValue={u.name}>
              {u.name}
            </SelectItem>
          ))}
        </Select>

        <Select
          label="File type"
          selectedKey={extension}
          onSelectionChange={(k) => k && setExtension(String(k))}
          triggerClassName="w-full"
        >
          <SelectItem id="all" textValue="All">All</SelectItem>
          {DEFAULT_ALLOWED_EXTENSIONS.map((ext) => (
            <SelectItem key={ext} id={ext} textValue={ext.toUpperCase()}>
              .{ext.toUpperCase()}
            </SelectItem>
          ))}
        </Select>

        <div className="grid grid-cols-2 gap-2">
          <Input label="From" type="date" value={fromDate} onChange={setFromDate} />
          <Input label="To" type="date" value={toDate} onChange={setToDate} />
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-80 w-full rounded-3xl" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={RiBarChartBoxLine}
          title={`No records in ${title}`}
          description="Try widening your date, user, or file type filters."
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border-button-default bg-background-primary-default">
          <table className="bui-table">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="whitespace-nowrap">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
