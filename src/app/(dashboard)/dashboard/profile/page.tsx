import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { ProfileClient } from "@/features/profile/profile-client";
import { requirePageAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";

export const metadata: Metadata = {
  title: "My Profile & Security",
};

async function ProfileGate() {
  const { user } = await requirePageAuth();
  const record = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      name: true,
      email: true,
      employeeId: true,
      phoneNumber: true,
      designation: true,
      avatarUrl: true,
      twoFactorEnabled: true,
      lastLoginAt: true,
      createdAt: true,
      userRoles: { include: { role: { select: { name: true } } } },
      departmentMemberships: {
        include: { department: { select: { name: true } } },
      },
    },
  });

  return (
    <ProfileClient
      initial={{
        id: record.id,
        name: record.name,
        email: record.email,
        employeeId: record.employeeId,
        phoneNumber: record.phoneNumber,
        designation: record.designation,
        avatarUrl: record.avatarUrl,
        twoFactorEnabled: record.twoFactorEnabled,
        lastLoginAt: record.lastLoginAt?.toISOString() ?? null,
        createdAt: record.createdAt.toISOString(),
        roles: record.userRoles.map((r) => r.role.name),
        departments: record.departmentMemberships.map((d) => d.department.name),
      }}
    />
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
      <ProfileGate />
    </Suspense>
  );
}
