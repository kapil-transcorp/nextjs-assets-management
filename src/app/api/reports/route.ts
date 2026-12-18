import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import {
  buildAccessibleFileWhere,
  requireSystemPermission,
} from "@/lib/permissions/evaluator";
import { formatBytes, formatDate } from "@/utils/format";

type ReportType =
  | "asset-inventory"
  | "file-uploads"
  | "file-downloads"
  | "user-activity"
  | "deleted-assets"
  | "security-audit";

export async function GET(request: NextRequest) {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "reports.view");
    }

    const sp = request.nextUrl.searchParams;
    const type = (sp.get("type") || "asset-inventory") as ReportType;
    const format = (sp.get("format") || "json") as "json" | "csv" | "xlsx" | "pdf";
    const departmentId = "";
    const userId = sp.get("userId") || "";
    const extension = (sp.get("extension") || "").toLowerCase();
    const fromStr = sp.get("from");
    const toStr = sp.get("to");

    const dateFilter =
      fromStr || toStr
        ? {
            ...(fromStr ? { gte: new Date(fromStr) } : {}),
            ...(toStr ? { lte: new Date(`${toStr}T23:59:59.999Z`) } : {}),
          }
        : undefined;

    const filePermWhere = await buildAccessibleFileWhere(ctx);

    let title = "Asset Inventory Report";
    let columns: string[] = [];
    let rows: string[][] = [];

    if (type === "asset-inventory" || type === "file-uploads") {
      title =
        type === "file-uploads"
          ? "File Upload Report"
          : "Asset Inventory Report";
      columns = [
        "File Name",
        "Type",
        "Size",
        "Version",
        "Folder",
        "Owner",
        "Uploaded",
      ];
      const files = await prisma.file.findMany({
        where: {
          ...filePermWhere,
          isDeleted: false,
          ...(departmentId ? { departmentId } : {}),
          ...(userId ? { ownerId: userId } : {}),
          ...(extension ? { extension } : {}),
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 500,
        include: {
          folder: { select: { name: true } },
          owner: { select: { name: true } },
        },
      });
      rows = files.map((f) => [
        f.name,
        f.extension.toUpperCase(),
        formatBytes(Number(f.sizeBytes)),
        `v${f.currentVersionNumber}`,
        f.folder?.name ?? "Root",
        f.owner.name,
        formatDate(f.createdAt),
      ]);
    } else if (type === "file-downloads") {
      title = "File Download Report";
      columns = ["File Name", "Type", "User", "Downloaded At"];
      const acts = await prisma.recentActivity.findMany({
        where: {
          actionType: "DOWNLOADED",
          file: {
            ...filePermWhere,
            ...(departmentId ? { departmentId } : {}),
            ...(extension ? { extension } : {}),
          },
          ...(userId ? { userId } : {}),
          ...(dateFilter ? { occurredAt: dateFilter } : {}),
        },
        orderBy: { occurredAt: "desc" },
        take: 500,
        include: {
          user: { select: { name: true } },
          file: {
            select: {
              name: true,
              extension: true,
            },
          },
        },
      });
      rows = acts.map((a) => [
        a.file.name,
        a.file.extension.toUpperCase(),
        a.user.name,
        formatDate(a.occurredAt, { includeTime: true }),
      ]);
    } else if (type === "user-activity" || type === "security-audit") {
      title =
        type === "security-audit"
          ? "Security Audit Report"
          : "User Activity Report";
      columns = ["User", "Action", "Resource", "Status", "IP Address", "Timestamp"];
      const logs = await prisma.auditLog.findMany({
        where: {
          ...(userId ? { actorId: userId } : {}),
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(type === "security-audit"
            ? {
                OR: [
                  { status: { in: ["FAILURE", "DENIED"] } },
                  { action: { startsWith: "AUTH_" } },
                  { action: { contains: "PERMISSION" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 500,
        include: { actor: { select: { name: true, email: true } } },
      });
      rows = logs.map((l) => [
        l.actor ? `${l.actor.name} (${l.actor.email})` : "System",
        l.action,
        l.description,
        l.status,
        l.ipAddress || "—",
        formatDate(l.createdAt, { includeTime: true }),
      ]);
    } else if (type === "deleted-assets") {
      title = "Deleted Assets Report";
      columns = ["Asset Name", "Type", "Size", "Deleted By", "Deleted At", "Purge Date"];
      const deletedFiles = await prisma.file.findMany({
        where: { ...filePermWhere, isDeleted: true },
        orderBy: { deletedAt: "desc" },
        take: 500,
        include: { deletedBy: { select: { name: true } } },
      });
      rows = deletedFiles.map((f) => [
        f.name,
        f.extension.toUpperCase(),
        formatBytes(Number(f.sizeBytes)),
        f.deletedBy?.name ?? "System",
        formatDate(f.deletedAt),
        formatDate(f.scheduledPurgeAt),
      ]);
    }

    if (format === "csv") {
      const escapeCsv = (val: string) =>
        `"${String(val).replace(/"/g, '""')}"`;
      const csvLines = [
        columns.map(escapeCsv).join(","),
        ...rows.map((r) => r.map(escapeCsv).join(",")),
      ];
      return new NextResponse(csvLines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${type}-report.csv"`,
        },
      });
    }

    if (format === "xlsx") {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(title.slice(0, 31));
      ws.addRow(columns);
      ws.getRow(1).font = { bold: true };
      for (const r of rows) ws.addRow(r);
      const buffer = await wb.xlsx.writeBuffer();
      return new NextResponse(Buffer.from(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${type}-report.xlsx"`,
        },
      });
    }

    if (format === "pdf") {
      const doc = new jsPDF({ orientation: "landscape" });
      doc.setFontSize(14);
      doc.text(title, 14, 16);
      doc.setFontSize(9);
      doc.text(`Generated: ${new Date().toISOString()}`, 14, 22);
      autoTable(doc, {
        head: [columns],
        body: rows,
        startY: 28,
        styles: { fontSize: 8 },
      });
      const pdfBytes = Buffer.from(doc.output("arraybuffer"));
      return new NextResponse(pdfBytes, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${type}-report.pdf"`,
        },
      });
    }

    return jsonOk({ title, type, columns, rows });
  } catch (error) {
    return handleApiError(error);
  }
}
