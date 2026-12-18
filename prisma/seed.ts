import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import {
  DEFAULT_ALLOWED_EXTENSIONS,
  DEFAULT_APP_NAME,
  DEFAULT_MAX_UPLOAD_MB,
  DEFAULT_TRASH_RETENTION_DAYS,
  SYSTEM_ROLE_SLUGS,
} from "../src/config/constants";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run prisma/seed.ts");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const SYSTEM_PERMISSIONS = [
  { key: "users.view", name: "View Users", category: "Users" },
  { key: "users.manage", name: "Manage Users", category: "Users" },
  { key: "departments.view", name: "View Departments", category: "Departments" },
  { key: "departments.manage", name: "Manage Departments", category: "Departments" },
  { key: "roles.manage", name: "Manage Roles", category: "Access Control" },
  { key: "permissions.manage", name: "Manage Permissions", category: "Access Control" },
  { key: "storage.view", name: "View Storage", category: "Storage" },
  { key: "storage.manage", name: "Manage Storage", category: "Storage" },
  { key: "audit.view", name: "View Audit Logs", category: "Monitoring" },
  { key: "reports.view", name: "View Reports", category: "Reports" },
  { key: "reports.export", name: "Export Reports", category: "Reports" },
  { key: "settings.manage", name: "Manage General Settings", category: "Settings" },
  { key: "settings.security", name: "Manage Security Settings", category: "Settings" },
  { key: "trash.purge", name: "Permanently Delete Trash", category: "Assets" },
  { key: "sharing.external", name: "Create External Share Links", category: "Sharing" },
];

const ADMIN_PERMISSION_KEYS = new Set([
  "users.view",
  "users.manage",
  "departments.view",
  "storage.view",
  "audit.view",
  "reports.view",
  "reports.export",
]);

const DEFAULT_DEPARTMENTS = [
  { name: "IT", slug: "it", description: "Information Technology & Infrastructure", quotaGb: 25 },
  { name: "HR", slug: "hr", description: "Human Resources & People Operations", quotaGb: 15 },
  { name: "Finance", slug: "finance", description: "Corporate Finance & Accounting", quotaGb: 20 },
  { name: "Compliance", slug: "compliance", description: "Regulatory & Risk Compliance", quotaGb: 15 },
  { name: "Operations", slug: "operations", description: "Business & Field Operations", quotaGb: 20 },
  { name: "Marketing", slug: "marketing", description: "Brand, Creative & Campaigns", quotaGb: 30 },
  { name: "Administration", slug: "administration", description: "Executive & Facilities Administration", quotaGb: 10 },
  { name: "Legal", slug: "legal", description: "Corporate Legal & Contracts", quotaGb: 15 },
  { name: "Sales", slug: "sales", description: "Enterprise Sales & Enablement", quotaGb: 15 },
];

async function main() {
  console.log("Seeding Enterprise Asset Management database...");

  // 1. Permissions
  const permRecords = new Map<string, string>();
  for (const p of SYSTEM_PERMISSIONS) {
    const rec = await prisma.permission.upsert({
      where: { key: p.key },
      update: { name: p.name, category: p.category },
      create: p,
    });
    permRecords.set(p.key, rec.id);
  }

  // 2. Roles
  const superAdminRole = await prisma.role.upsert({
    where: { slug: SYSTEM_ROLE_SLUGS.SUPER_ADMIN },
    update: { name: "Super Admin", isSystem: true, priority: 100 },
    create: {
      name: "Super Admin",
      slug: SYSTEM_ROLE_SLUGS.SUPER_ADMIN,
      description: "Full unrestricted system, security, storage, and asset control.",
      isSystem: true,
      priority: 100,
    },
  });

  const adminRole = await prisma.role.upsert({
    where: { slug: SYSTEM_ROLE_SLUGS.ADMIN },
    update: { name: "Admin", isSystem: true, priority: 50 },
    create: {
      name: "Admin",
      slug: SYSTEM_ROLE_SLUGS.ADMIN,
      description: "Department-scoped user, folder, file, and reporting administrator.",
      isSystem: true,
      priority: 50,
    },
  });

  const userRole = await prisma.role.upsert({
    where: { slug: SYSTEM_ROLE_SLUGS.USER },
    update: { name: "User", isSystem: true, priority: 10 },
    create: {
      name: "User",
      slug: SYSTEM_ROLE_SLUGS.USER,
      description: "Standard enterprise user accessing authorized folders and files.",
      isSystem: true,
      priority: 10,
    },
  });

  // Sync RolePermissions
  for (const permId of permRecords.values()) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: superAdminRole.id, permissionId: permId },
      },
      update: {},
      create: { roleId: superAdminRole.id, permissionId: permId },
    });
  }

  for (const key of ADMIN_PERMISSION_KEYS) {
    const permId = permRecords.get(key);
    if (!permId) continue;
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: adminRole.id, permissionId: permId },
      },
      update: {},
      create: { roleId: adminRole.id, permissionId: permId },
    });
  }

  // 3. Users
  const superEmail = (
    process.env.SEED_SUPER_ADMIN_EMAIL || "superadmin@company.local"
  ).toLowerCase();
  const adminEmail = (
    process.env.SEED_ADMIN_EMAIL || "admin@company.local"
  ).toLowerCase();
  const userEmail = (
    process.env.SEED_USER_EMAIL || "user@company.local"
  ).toLowerCase();

  const superPass = await bcrypt.hash(
    process.env.SEED_SUPER_ADMIN_PASSWORD || "ChangeMe!SuperAdmin2026",
    12,
  );
  const adminPass = await bcrypt.hash(
    process.env.SEED_ADMIN_PASSWORD || "ChangeMe!Admin2026",
    12,
  );
  const standardPass = await bcrypt.hash(
    process.env.SEED_USER_PASSWORD || "ChangeMe!User2026",
    12,
  );

  const superAdminUser = await prisma.user.upsert({
    where: { email: superEmail },
    update: { name: "Elena Vance", designation: "Chief Information Security Officer", isActive: true },
    create: {
      email: superEmail,
      name: "Elena Vance",
      passwordHash: superPass,
      employeeId: "EMP-0001",
      designation: "Chief Information Security Officer",
      isActive: true,
      emailVerified: new Date(),
    },
  });

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { name: "Marcus Chen", designation: "IT & Finance Operations Admin", isActive: true },
    create: {
      email: adminEmail,
      name: "Marcus Chen",
      passwordHash: adminPass,
      employeeId: "EMP-0002",
      designation: "IT & Finance Operations Admin",
      isActive: true,
      emailVerified: new Date(),
    },
  });

  const regularUser = await prisma.user.upsert({
    where: { email: userEmail },
    update: { name: "Priya Nair", designation: "Senior Brand Strategist", isActive: true },
    create: {
      email: userEmail,
      name: "Priya Nair",
      passwordHash: standardPass,
      employeeId: "EMP-0003",
      designation: "Senior Brand Strategist",
      isActive: true,
      emailVerified: new Date(),
    },
  });

  for (const [uid, rid] of [
    [superAdminUser.id, superAdminRole.id],
    [adminUser.id, adminRole.id],
    [regularUser.id, userRole.id],
  ] as const) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: uid, roleId: rid } },
      update: {},
      create: { userId: uid, roleId: rid },
    });
    await prisma.notificationPreference.upsert({
      where: { userId: uid },
      update: {},
      create: { userId: uid },
    });
  }

  // 4. Departments
  const deptMap = new Map<string, string>();
  for (const d of DEFAULT_DEPARTMENTS) {
    const dept = await prisma.department.upsert({
      where: { slug: d.slug },
      update: {
        name: d.name,
        description: d.description,
        quotaBytes: BigInt(d.quotaGb) * BigInt(1024) * BigInt(1024) * BigInt(1024),
      },
      create: {
        name: d.name,
        slug: d.slug,
        description: d.description,
        quotaBytes: BigInt(d.quotaGb) * BigInt(1024) * BigInt(1024) * BigInt(1024),
        adminUserId: d.slug === "it" || d.slug === "finance" ? adminUser.id : superAdminUser.id,
      },
    });
    deptMap.set(d.slug, dept.id);
  }

  const itDeptId = deptMap.get("it")!;
  const financeDeptId = deptMap.get("finance")!;
  const marketingDeptId = deptMap.get("marketing")!;

  await prisma.departmentMember.upsert({
    where: { departmentId_userId: { departmentId: itDeptId, userId: adminUser.id } },
    update: { isDeptAdmin: true },
    create: { departmentId: itDeptId, userId: adminUser.id, isDeptAdmin: true },
  });
  await prisma.departmentMember.upsert({
    where: { departmentId_userId: { departmentId: financeDeptId, userId: adminUser.id } },
    update: { isDeptAdmin: true },
    create: { departmentId: financeDeptId, userId: adminUser.id, isDeptAdmin: true },
  });
  await prisma.departmentMember.upsert({
    where: { departmentId_userId: { departmentId: marketingDeptId, userId: regularUser.id } },
    update: { isDeptAdmin: false },
    create: { departmentId: marketingDeptId, userId: regularUser.id, isDeptAdmin: false },
  });

  // 5. Storage Provider & Quotas
  const useS3ByDefault =
    process.env.STORAGE_PROVIDER === "s3" && Boolean(process.env.S3_BUCKET);

  await prisma.storageProvider.upsert({
    where: { name: "Local Private Storage" },
    update: { isDefault: !useS3ByDefault, isActive: true },
    create: {
      name: "Local Private Storage",
      type: "LOCAL",
      isDefault: !useS3ByDefault,
      isActive: true,
      config: {
        basePath: process.env.LOCAL_STORAGE_PATH || "./storage/private",
      },
    },
  });

  if (useS3ByDefault && process.env.S3_BUCKET) {
    await prisma.storageProvider.upsert({
      where: { name: "S3 Object Storage" },
      update: {
        isDefault: true,
        isActive: true,
        config: {
          region: process.env.S3_REGION || "auto",
          bucket: process.env.S3_BUCKET,
          endpoint: process.env.S3_ENDPOINT || "",
          forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
        },
      },
      create: {
        name: "S3 Object Storage",
        type: "S3",
        isDefault: true,
        isActive: true,
        config: {
          region: process.env.S3_REGION || "auto",
          bucket: process.env.S3_BUCKET,
          endpoint: process.env.S3_ENDPOINT || "",
          forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
        },
      },
    });
  }

  const existingOrgQuota = await prisma.storageQuota.findFirst({
    where: { targetType: "ORGANIZATION", targetId: null },
  });
  if (!existingOrgQuota) {
    await prisma.storageQuota.create({
      data: {
        targetType: "ORGANIZATION",
        targetId: null,
        limitBytes:
          BigInt(Number(process.env.DEFAULT_ORG_QUOTA_GB || 100)) *
          BigInt(1024) *
          BigInt(1024) *
          BigInt(1024),
        warningThresholdPct: 85,
      },
    });
  }

  // 6. System Settings
  const defaultSettings = [
    {
      key: "general.branding",
      category: "general",
      value: {
        appName: process.env.APP_NAME || DEFAULT_APP_NAME,
        organizationName: "Enterprise Corp",
        logoUrl: null,
        faviconUrl: null,
        timeZone: "UTC",
        dateFormat: "MMM d, yyyy",
        language: "en-US",
      },
    },
    {
      key: "storage.policy",
      category: "storage",
      value: {
        activeProvider: process.env.STORAGE_PROVIDER || "local",
        maxUploadSizeMb: DEFAULT_MAX_UPLOAD_MB,
        trashRetentionDays: DEFAULT_TRASH_RETENTION_DAYS,
        allowedExtensions: [...DEFAULT_ALLOWED_EXTENSIONS],
      },
    },
    {
      key: "security.policy",
      category: "security",
      value: {
        minPasswordLength: 10,
        requireComplexity: true,
        sessionDurationSeconds: 28800,
        maxLoginAttempts: 5,
        lockoutMinutes: 15,
        requireTwoFactorForAdmins: false,
        externalSharingEnabled: false,
        defaultShareExpiryDays: 7,
      },
    },
  ];

  for (const setting of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: {
        key: setting.key,
        category: setting.category,
        value: setting.value,
      },
    });
  }

  // 7. Starter Folders if none exist
  const folderCount = await prisma.folder.count();
  if (folderCount === 0) {
    const itFolder = await prisma.folder.create({
      data: {
        name: "IT Infrastructure & Runbooks",
        description: "System architecture diagrams, disaster recovery, and operational SOPs.",
        color: "blue",
        departmentId: itDeptId,
        ownerId: adminUser.id,
        depth: 0,
      },
    });
    await prisma.folder.update({
      where: { id: itFolder.id },
      data: { path: `/${itFolder.id}` },
    });

    const financeFolder = await prisma.folder.create({
      data: {
        name: "Finance FY26 Governance",
        description: "Quarterly audits, budget sheets, and treasury statements.",
        color: "teal",
        departmentId: financeDeptId,
        ownerId: adminUser.id,
        depth: 0,
      },
    });
    await prisma.folder.update({
      where: { id: financeFolder.id },
      data: { path: `/${financeFolder.id}` },
    });

    const marketingFolder = await prisma.folder.create({
      data: {
        name: "Brand & Campaign Assets",
        description: "Approved brand kits, campaign decks, and media deliverables.",
        color: "purple",
        departmentId: marketingDeptId,
        ownerId: regularUser.id,
        depth: 0,
      },
    });
    await prisma.folder.update({
      where: { id: marketingFolder.id },
      data: { path: `/${marketingFolder.id}` },
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
