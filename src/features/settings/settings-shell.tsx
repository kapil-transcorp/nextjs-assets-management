"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  RiFileSettingsLine,
  RiLockPasswordLine,
  RiMailSendLine,
  RiSettings3Line,
} from "@remixicon/react";
import { PageHeader } from "@/components/layout/page-header";
import { cx } from "@/utils/cx";

const SETTINGS_NAV = [
  {
    href: "/dashboard/settings",
    label: "General & Appearance",
    icon: RiSettings3Line,
    superAdminOnly: false,
  },
  {
    href: "/dashboard/settings/policies",
    label: "Upload & Asset Policies",
    icon: RiFileSettingsLine,
    superAdminOnly: true,
  },
  {
    href: "/dashboard/settings/security",
    label: "Security Policy",
    icon: RiLockPasswordLine,
    superAdminOnly: true,
  },
  {
    href: "/dashboard/settings/email",
    label: "Email & SMTP",
    icon: RiMailSendLine,
    superAdminOnly: true,
  },
];

export function SettingsShell({
  title,
  description,
  isSuperAdmin,
  children,
}: {
  title: string;
  description: string;
  isSuperAdmin: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const visibleItems = SETTINGS_NAV.filter(
    (item) => !item.superAdminOnly || isSuperAdmin,
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} />

      <div className="flex flex-wrap gap-2 border-b border-separator-border pb-3">
        {visibleItems.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cx(
                "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-body-medium transition-colors",
                active
                  ? "bg-background-secondary-default text-text-primary shadow-2xs"
                  : "text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      {children}
    </div>
  );
}
