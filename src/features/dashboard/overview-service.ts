import { prisma } from "@/lib/database/prisma";
import type { AuthenticatedSession } from "@/lib/auth/session";
import {
  buildAccessibleFileWhere,
  buildAccessibleFolderWhere,
} from "@/lib/permissions/evaluator";

export type OverviewRangePreset = "7d" | "30d" | "90d" | "custom";

export interface OverviewChartPoint {
  label: string;
  uploads: number;
  downloads: number;
  storageMb: number;
  activities: number;
}

export interface DashboardOverviewData {
  role: "Super Admin" | "Admin" | "User";
  range: {
    preset: OverviewRangePreset;
    from: string;
    to: string;
  };
  stats: {
    totalAssets: number;
    totalFolders: number;
    totalUsers: number;
    totalDepartments: number;
    totalStorageUsedBytes: number;
    availableStorageBytes: number;
    quotaBytes: number;
    filesUploadedThisMonth: number;
    myUploadsCount: number;
  };
  timeSeries: OverviewChartPoint[];
  fileTypeDistribution: { category: string; count: number; sizeBytes: number }[];
  departmentStorage: { name: string; sizeBytes: number; fileCount: number }[];
  recentUploads: {
    id: string;
    name: string;
    extension: string;
    sizeBytes: number;
    folderName: string;
    ownerName: string;
    createdAt: string;
  }[];
  recentFolders: {
    id: string;
    name: string;
    color: string;
    fileCount: number;
    updatedAt: string;
  }[];
  frequentFiles: {
    id: string;
    name: string;
    extension: string;
    accessCount: number;
  }[];
  recentActivity: {
    id: string;
    action: string;
    description: string;
    actorName: string;
    createdAt: string;
  }[];
  pendingAccessRequests: {
    id: string;
    requesterName: string;
    resourceName: string;
    resourceType: string;
    createdAt: string;
  }[];
  recentNotifications: {
    id: string;
    title: string;
    message: string;
    isRead: boolean;
    createdAt: string;
  }[];
}

export async function getDashboardOverviewData(
  auth: AuthenticatedSession,
  preset: OverviewRangePreset = "30d",
  customFrom?: string,
  customTo?: string,
): Promise<DashboardOverviewData> {
  const { user, ctx } = auth;
  const now = new Date();
  let fromDate = new Date(now);
  let toDate = new Date(now);

  if (preset === "7d") {
    fromDate.setDate(now.getDate() - 6);
  } else if (preset === "90d") {
    fromDate.setDate(now.getDate() - 89);
  } else if (preset === "custom" && customFrom && customTo) {
    const parsedFrom = new Date(customFrom);
    const parsedTo = new Date(customTo);
    if (!Number.isNaN(parsedFrom.getTime()) && !Number.isNaN(parsedTo.getTime())) {
      fromDate = parsedFrom;
      toDate = parsedTo;
    } else {
      fromDate.setDate(now.getDate() - 29);
    }
  } else {
    fromDate.setDate(now.getDate() - 29);
  }
  fromDate.setHours(0, 0, 0, 0);
  toDate.setHours(23, 59, 59, 999);

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [filePermWhere, folderPermWhere] = await Promise.all([
    buildAccessibleFileWhere(ctx),
    buildAccessibleFolderWhere(ctx),
  ]);

  const [
    totalAssets,
    totalFolders,
    totalUsers,
    fileStorageAgg,
    versionStorageAgg,
    orgQuota,
    filesUploadedThisMonth,
    myUploadsCount,
    accessibleFiles,
    recentUploads,
    recentFolders,
    recentActivities,
    auditLogs,
  ] = await Promise.all([
    prisma.file.count({ where: { ...filePermWhere, isDeleted: false } }),
    prisma.folder.count({ where: { ...folderPermWhere, isDeleted: false } }),
    prisma.user.count({ where: { deletedAt: null, isActive: true } }),
    prisma.file.aggregate({
      where: { ...filePermWhere, isDeleted: false },
      _sum: { sizeBytes: true },
    }),
    prisma.fileVersion.aggregate({
      where: { file: { ...filePermWhere } },
      _sum: { sizeBytes: true },
    }),
    prisma.storageQuota.findFirst({
      where: { targetType: "ORGANIZATION", targetId: null },
    }),
    prisma.file.count({
      where: {
        ...filePermWhere,
        isDeleted: false,
        createdAt: { gte: monthStart },
      },
    }),
    prisma.file.count({
      where: {
        ownerId: user.id,
        isDeleted: false,
      },
    }),
    prisma.file.findMany({
      where: { ...filePermWhere, isDeleted: false },
      select: {
        id: true,
        extension: true,
        sizeBytes: true,
        createdAt: true,
        department: { select: { name: true } },
      },
    }),
    prisma.file.findMany({
      where: { ...filePermWhere, isDeleted: false },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        name: true,
        extension: true,
        sizeBytes: true,
        createdAt: true,
        folder: { select: { name: true } },
        owner: { select: { name: true } },
      },
    }),
    prisma.folder.findMany({
      where: { ...folderPermWhere, isDeleted: false },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: {
        id: true,
        name: true,
        color: true,
        updatedAt: true,
        _count: { select: { files: { where: { isDeleted: false } } } },
      },
    }),
    prisma.recentActivity.findMany({
      where: {
        occurredAt: { gte: fromDate, lte: toDate },
        file: { ...filePermWhere, isDeleted: false },
      },
      select: {
        fileId: true,
        actionType: true,
        occurredAt: true,
        file: { select: { name: true, extension: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: {
        createdAt: { gte: fromDate, lte: toDate },
        ...(ctx.isSuperAdmin || ctx.isAdmin ? {} : { actorId: user.id }),
      },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        id: true,
        action: true,
        description: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
  ]);
  const totalDepartments = 0;

  const totalStorageUsedBytes = Math.max(
    Number(fileStorageAgg._sum.sizeBytes ?? 0),
    Number(versionStorageAgg._sum.sizeBytes ?? 0),
  );
  const quotaBytes = Number(
    orgQuota?.limitBytes ?? BigInt(100) * BigInt(1024) * BigInt(1024) * BigInt(1024),
  );
  const availableStorageBytes = Math.max(0, quotaBytes - totalStorageUsedBytes);

  // Build daily buckets across the requested range (up to 14 buckets for clean chart display)
  const totalDays = Math.max(
    1,
    Math.ceil((toDate.getTime() - fromDate.getTime()) / (24 * 60 * 60 * 1000)),
  );
  const bucketCount = Math.min(14, totalDays);
  const bucketMs = (toDate.getTime() - fromDate.getTime()) / bucketCount;

  const buckets: OverviewChartPoint[] = Array.from({ length: bucketCount }, (_, i) => {
    const d = new Date(fromDate.getTime() + i * bucketMs);
    return {
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      uploads: 0,
      downloads: 0,
      storageMb: 0,
      activities: 0,
    };
  });

  for (const f of accessibleFiles) {
    if (f.createdAt >= fromDate && f.createdAt <= toDate) {
      const idx = Math.min(
        bucketCount - 1,
        Math.max(0, Math.floor((f.createdAt.getTime() - fromDate.getTime()) / bucketMs)),
      );
      buckets[idx].uploads += 1;
    }
  }

  let cumulativeBytes = accessibleFiles
    .filter((f) => f.createdAt < fromDate)
    .reduce((acc, f) => acc + Number(f.sizeBytes), 0);

  for (let i = 0; i < bucketCount; i++) {
    const start = fromDate.getTime() + i * bucketMs;
    const end = start + bucketMs;
    const added = accessibleFiles
      .filter((f) => f.createdAt.getTime() >= start && f.createdAt.getTime() < end)
      .reduce((acc, f) => acc + Number(f.sizeBytes), 0);
    cumulativeBytes += added;
    buckets[i].storageMb = Number((cumulativeBytes / (1024 * 1024)).toFixed(2));
  }

  const fileAccessCounts = new Map<
    string,
    { id: string; name: string; extension: string; count: number }
  >();
  for (const act of recentActivities) {
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((act.occurredAt.getTime() - fromDate.getTime()) / bucketMs)),
    );
    buckets[idx].activities += 1;
    if (act.actionType === "DOWNLOADED") buckets[idx].downloads += 1;
    if (act.actionType === "UPLOADED") buckets[idx].uploads += 0;

    const existing = fileAccessCounts.get(act.fileId);
    if (existing) {
      existing.count += 1;
    } else {
      fileAccessCounts.set(act.fileId, {
        id: act.fileId,
        name: act.file.name,
        extension: act.file.extension,
        count: 1,
      });
    }
  }

  // Distribution by file category
  const typeMap = new Map<string, { count: number; sizeBytes: number }>();
  const deptMap = new Map<string, { sizeBytes: number; fileCount: number }>();
  for (const f of accessibleFiles) {
    const ext = f.extension.toUpperCase() || "OTHER";
    const t = typeMap.get(ext) ?? { count: 0, sizeBytes: 0 };
    t.count += 1;
    t.sizeBytes += Number(f.sizeBytes);
    typeMap.set(ext, t);

    const deptName = f.department?.name || "Unassigned";
    const d = deptMap.get(deptName) ?? { sizeBytes: 0, fileCount: 0 };
    d.sizeBytes += Number(f.sizeBytes);
    d.fileCount += 1;
    deptMap.set(deptName, d);
  }

  const role: "Super Admin" | "Admin" | "User" = ctx.isSuperAdmin
    ? "Super Admin"
    : ctx.isAdmin
      ? "Admin"
      : "User";

  return {
    role,
    range: {
      preset,
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
    },
    stats: {
      totalAssets,
      totalFolders,
      totalUsers,
      totalDepartments,
      totalStorageUsedBytes,
      availableStorageBytes,
      quotaBytes,
      filesUploadedThisMonth,
      myUploadsCount,
    },
    timeSeries: buckets,
    fileTypeDistribution: [...typeMap.entries()]
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    departmentStorage: [...deptMap.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.sizeBytes - a.sizeBytes)
      .slice(0, 6),
    recentUploads: recentUploads.map((f) => ({
      id: f.id,
      name: f.name,
      extension: f.extension,
      sizeBytes: Number(f.sizeBytes),
      folderName: f.folder?.name ?? "Root",
      ownerName: f.owner.name,
      createdAt: f.createdAt.toISOString(),
    })),
    recentFolders: recentFolders.map((f) => ({
      id: f.id,
      name: f.name,
      color: f.color,
      fileCount: f._count.files,
      updatedAt: f.updatedAt.toISOString(),
    })),
    frequentFiles: [...fileAccessCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((f) => ({
        id: f.id,
        name: f.name,
        extension: f.extension,
        accessCount: f.count,
      })),
    recentActivity: auditLogs.slice(0, 6).map((a) => ({
      id: a.id,
      action: a.action,
      description: a.description,
      actorName: a.actor?.name ?? "System",
      createdAt: a.createdAt.toISOString(),
    })),
    pendingAccessRequests: [],
    recentNotifications: [],
  };
}
