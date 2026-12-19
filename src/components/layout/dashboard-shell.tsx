"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  RiAddLine,
  RiBarChartBoxLine,
  RiDeleteBinLine,
  RiFileHistoryLine,
  RiFolderAddLine,
  RiFolderLine,
  RiFolderUserLine,
  RiGroupLine,
  RiHistoryLine,
  RiHome5Line,
  RiLockPasswordLine,
  RiLogoutBoxRLine,
  RiQuestionLine,
  RiSearchLine,
  RiSettings3Line,
  RiShieldKeyholeLine,
  RiShieldUserLine,
  RiSideBarLine,
  RiStackLine,
  RiStarLine,
  RiUploadCloud2Line,
  RiUserAddLine,
  RiUserLine,
} from "@remixicon/react";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip } from "@/components/base/badges/chip";
import {
  Breadcrumb,
  BreadcrumbItem,
} from "@/components/base/breadcrumb/breadcrumb";
import { Button } from "@/components/base/buttons/button";
import {
  Drawer,
  DrawerBody,
  DrawerHeader,
} from "@/components/base/drawer/drawer";
import {
  Dropdown,
  DropdownDivider,
  DropdownGroup,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@/components/base/dropdown/dropdown";
import { Kbd } from "@/components/base/kbd/kbd";
import { toast } from "@/components/base/toast/toast";
import {
  ScrollFade,
  useScrollFade,
} from "@/components/foundations/scroll-fade/scroll-fade";
import { GlobalSearchPalette } from "@/components/layout/global-search-palette";
import { AppLogo } from "@/components/shared/app-logo";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import type { ShellData } from "@/lib/services/shell-data";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  setSearchOpen,
  setSidebarCollapsedOverride,
} from "@/store/slices/ui-slice";
import { invalidateAllWorkspace } from "@/store/slices/workspace-slice";
import { cx } from "@/utils/cx";

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

interface NavLinkItem {
  key: string;
  label: string;
  href: string;
  icon: IconComponent;
  badge?: number;
  children?: { key: string; label: string; href: string }[];
}

interface NavGroup {
  key: string;
  title: string;
  items: NavLinkItem[];
}

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Overview",
  assets: "All Assets",
  folders: "Folders",
  files: "File Details",
  "my-files": "My Files",
  recent: "Recent Files",
  favorites: "Favorites",
  trash: "Trash",
  users: "Users",
  create: "Create User",
  departments: "Departments",
  roles: "Roles",
  "activity-logs": "Activity Logs",
  storage: "Storage Management",
  reports: "Reports",
  notifications: "Notifications",
  settings: "Settings",
  security: "Security",
  email: "Email & SMTP",
  profile: "Profile",
  help: "Help & Support",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function DashboardShell({
  shell,
  children,
}: {
  shell: ShellData;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const dispatch = useAppDispatch();
  const collapsedOverride = useAppSelector(
    (state) => state.ui.sidebarCollapsedOverride,
  );
  const searchOpen = useAppSelector((state) => state.ui.searchOpen);
  const [mobileOpen, setMobileOpen] = useState(false);

  const storedCollapsed = useSyncExternalStore(
    (cb) => {
      const h = () => cb();
      window.addEventListener("asset-dam:prefs-change", h);
      window.addEventListener("storage", h);
      return () => {
        window.removeEventListener("asset-dam:prefs-change", h);
        window.removeEventListener("storage", h);
      };
    },
    () => window.localStorage.getItem("asset-dam:sidebar-collapsed") === "true",
    () => false,
  );
  const sidebarStyle = useSyncExternalStore(
    (cb) => {
      const h = () => cb();
      window.addEventListener("asset-dam:prefs-change", h);
      window.addEventListener("storage", h);
      return () => {
        window.removeEventListener("asset-dam:prefs-change", h);
        window.removeEventListener("storage", h);
      };
    },
    () =>
      window.localStorage.getItem("asset-dam:sidebar-style") === "docked"
        ? "docked"
        : "floating",
    () => "floating",
  );
  const collapsed = collapsedOverride ?? storedCollapsed;
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const navFade = useScrollFade();

  const navGroups: NavGroup[] = useMemo(() => {
    const mainItems: NavLinkItem[] = [
      { key: "overview", label: "Overview", href: "/dashboard", icon: RiHome5Line },
      { key: "assets", label: "All Assets", href: "/dashboard/assets", icon: RiStackLine },
      {
        key: "folders",
        label: "Folders",
        href: "/dashboard/folders",
        icon: RiFolderLine,
      },
      { key: "my-files", label: "My Files", href: "/dashboard/my-files", icon: RiFolderUserLine },
      { key: "recent", label: "Recent Files", href: "/dashboard/recent", icon: RiHistoryLine },
      { key: "favorites", label: "Favorites", href: "/dashboard/favorites", icon: RiStarLine },
      { key: "trash", label: "Trash", href: "/dashboard/trash", icon: RiDeleteBinLine },
    ];

    const managementItems: NavLinkItem[] = [];
    if (shell.capabilities.canViewUsers) {
      managementItems.push({
        key: "users",
        label: "Users",
        href: "/dashboard/users",
        icon: RiGroupLine,
      });
    }
    if (shell.capabilities.canManageRoles) {
      managementItems.push({
        key: "roles",
        label: "Roles & Capabilities",
        href: "/dashboard/roles",
        icon: RiShieldUserLine,
      });
    }

    const monitoringItems: NavLinkItem[] = [];
    if (shell.capabilities.canViewAudit) {
      monitoringItems.push({
        key: "activity-logs",
        label: "Activity Logs",
        href: "/dashboard/activity-logs",
        icon: RiFileHistoryLine,
      });
    }
    if (shell.capabilities.canViewReports) {
      monitoringItems.push({
        key: "reports",
        label: "Reports",
        href: "/dashboard/reports",
        icon: RiBarChartBoxLine,
      });
    }

    const systemItems: NavLinkItem[] = [
      {
        key: "settings",
        label: "Settings",
        href: "/dashboard/settings",
        icon: RiSettings3Line,
      },
      {
        key: "help",
        label: "Help & Support",
        href: "/dashboard/help",
        icon: RiQuestionLine,
      },
    ];

    const groups: NavGroup[] = [{ key: "main", title: "Main", items: mainItems }];
    if (managementItems.length > 0) {
      groups.push({ key: "management", title: "Management", items: managementItems });
    }
    if (monitoringItems.length > 0) {
      groups.push({ key: "monitoring", title: "Monitoring", items: monitoringItems });
    }
    groups.push({ key: "system", title: "System", items: systemItems });
    return groups;
  }, [shell]);

  const breadcrumbs = useMemo(() => {
    const parts = pathname.split("/").filter(Boolean);
    if (parts.length <= 1) {
      return [{ label: "Overview", href: "/dashboard", current: true }];
    }
    return parts.map((segment, index) => {
      const href = `/${parts.slice(0, index + 1).join("/")}`;
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          segment,
        );
      const label = isUuid
        ? "Details"
        : SEGMENT_LABELS[segment] ||
          segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      return {
        label,
        href,
        current: index === parts.length - 1,
      };
    });
  }, [pathname]);

  async function handleSignOut() {
    dispatch(invalidateAllWorkspace());
    await signOut({ callbackUrl: "/login" });
  }

  async function handleLogoutAll() {
    const res = await fetch("/api/auth/logout-all", { method: "POST" });
    if (res.ok) {
      dispatch(invalidateAllWorkspace());
      toast.success("All sessions revoked", {
        description: "Signing you out from all devices.",
      });
      await signOut({ callbackUrl: "/login" });
    } else {
      toast.error("Failed to revoke sessions");
    }
  }

  const isRouteActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col gap-3 p-2.5">
        {/* Brand header */}
        <div
          className={cx(
            "flex h-10 shrink-0 items-center px-1.5",
            compact ? "justify-center" : "justify-between",
          )}
        >
          <Link
            href="/dashboard"
            onClick={() => isMobileDrawer && setMobileOpen(false)}
            className="flex min-w-0 items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
          >
            <AppLogo
              name={shell.branding.appName}
              logoUrl={shell.branding.logoUrl}
              compact={compact}
            />
          </Link>
        </div>

        {/* Quick Search button */}
        <div className="px-1">
          <button
            type="button"
            onClick={() => {
              if (isMobileDrawer) setMobileOpen(false);
              dispatch(setSearchOpen(true));
            }}
            aria-label="Global search"
            title={compact ? "Search (Ctrl+K)" : undefined}
            className={cx(
              "flex cursor-pointer items-center rounded-full bg-background-tertiary-default text-text-secondary transition-colors duration-150 hover:bg-background-tertiary-hover outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
              compact
                ? "size-9 justify-center"
                : "w-full justify-between px-3 py-2",
            )}
          >
            <span className="flex items-center gap-2">
              <RiSearchLine
                className="size-4.5 shrink-0 text-foreground-icon-secondary"
                aria-hidden
              />
              {!compact && (
                <span className="text-body-2-medium text-text-secondary">
                  Search assets...
                </span>
              )}
            </span>
            {!compact && <Kbd>⌘K</Kbd>}
          </button>
        </div>

        {/* Scrollable Navigation with BoardUI ScrollFade */}
        <div className="relative min-h-0 flex-1">
          <ScrollFade
            progress={navFade.progress}
            surfaceClassName="from-background-secondary-default"
          />
          <nav
            aria-label="Primary sidebar navigation"
            onScroll={navFade.onScroll}
            className="flex h-full flex-col gap-4 overflow-y-auto px-1 py-1 [scrollbar-width:none]"
          >
            {navGroups.map((group) => (
              <div key={group.key} className="flex flex-col gap-1">
                {!compact && (
                  <p className="px-2 pb-0.5 text-caption-1-semibold text-text-tertiary">
                    {group.title}
                  </p>
                )}
                {group.items.map((item) => {
                  const active = isRouteActive(item.href);
                  const Icon = item.icon;
                  const hasChildren =
                    !compact && item.children && item.children.length > 0;

                  return (
                    <div key={item.key} className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-1">
                        <Link
                          href={item.href}
                          onClick={() => isMobileDrawer && setMobileOpen(false)}
                          aria-current={active ? "page" : undefined}
                          title={compact ? item.label : undefined}
                          className={cx(
                            "flex min-w-0 flex-1 items-center rounded-2lg p-2 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                            compact ? "justify-center" : "justify-between",
                            active
                              ? "bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected"
                              : "text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={cx(
                                "size-4.5 shrink-0",
                                active
                                  ? "text-white"
                                  : "text-foreground-icon-secondary",
                              )}
                              aria-hidden
                            />
                            {!compact && (
                              <span className="truncate text-body-medium">
                                {item.label}
                              </span>
                            )}
                          </span>
                        </Link>
                      </div>

                      {hasChildren && (
                          <div className="flex flex-col gap-0.5 ps-7">
                            {item.children!.map((sub) => {
                              const subActive = pathname === sub.href;
                              return (
                                <Link
                                  key={sub.key}
                                  href={sub.href}
                                  onClick={() =>
                                    isMobileDrawer && setMobileOpen(false)
                                  }
                                  aria-current={subActive ? "page" : undefined}
                                  className={cx(
                                    "truncate rounded-lg px-2 py-1.5 text-body-2-medium transition-colors duration-150",
                                    subActive
                                      ? "bg-background-tertiary-default text-text-primary"
                                      : "text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary",
                                  )}
                                >
                                  {sub.label}
                                </Link>
                              );
                            })}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* User profile summary & logout */}
        <div
          className={cx(
            "flex shrink-0 items-center gap-2 rounded-2xl border border-border-button-default bg-background-primary-default p-2",
            compact && "justify-center p-1.5",
          )}
        >
          <Avatar
            size="md"
            src={shell.user.avatarUrl ?? undefined}
            initials={getInitials(shell.user.name)}
            color="blue"
          />
          {!compact && (
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body-2-medium text-text-primary">
                {shell.user.name}
              </span>
              <span className="truncate text-caption-1-regular text-text-tertiary">
                {shell.user.primaryRole}
              </span>
            </div>
          )}
          {!compact && (
            <Button
              variant="secondary"
              size="small"
              iconOnly
              leadingIcon={RiLogoutBoxRLine}
              aria-label="Sign out"
              onClick={handleSignOut}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-background-full">
      {/* Desktop Sidebar */}
      <aside
        className={cx(
          "sticky hidden shrink-0 flex-col border-border-button-default bg-background-secondary-default transition-[width] duration-300 ease-in-out lg:flex",
          sidebarStyle === "docked"
            ? "top-0 h-screen border-e"
            : "top-3 my-3 ms-3 h-[calc(100vh-24px)] rounded-3xl border shadow-sidebar",
          collapsed ? "w-[68px]" : "w-[260px]",
        )}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      <Drawer
        isOpen={mobileOpen}
        onOpenChange={setMobileOpen}
        placement="start"
        size="sm"
      >
        {() => (
          <>
            <DrawerHeader title={shell.branding.appName} />
            <DrawerBody className="p-0">{renderSidebarBody(true)}</DrawerBody>
          </>
        )}
      </Drawer>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-separator-border bg-background-full/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* Desktop collapse / Mobile drawer toggle */}
            <Button
              variant="secondary"
              size="small"
              iconOnly
              leadingIcon={RiSideBarLine}
              aria-label="Toggle sidebar"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileOpen(true);
                } else {
                  dispatch(setSidebarCollapsedOverride(!collapsed));
                }
              }}
            />

            <div className="hidden min-w-0 sm:block">
              <Breadcrumb>
                {breadcrumbs.map((crumb) => (
                  <BreadcrumbItem
                    key={crumb.href}
                    href={crumb.current ? undefined : crumb.href}
                    current={crumb.current}
                  >
                    {crumb.label}
                  </BreadcrumbItem>
                ))}
              </Breadcrumb>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Trigger */}
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiSearchLine}
              onClick={() => dispatch(setSearchOpen(true))}
              aria-label="Open global search"
            >
              <span className="hidden md:inline">Search</span>
              <Kbd className="ms-1 hidden md:inline-flex">⌘K</Kbd>
            </Button>

            {/* Quick Create Dropdown */}
            <Dropdown isOpen={quickCreateOpen} onOpenChange={setQuickCreateOpen}>
              <DropdownTrigger
                aria-label="Quick create"
                className="flex h-8 items-center gap-1 rounded-lg border border-border-button-default bg-background-primary-default px-2.5 text-body-medium text-text-primary transition-colors duration-150 hover:border-border-button-hover hover:bg-background-primary-hover"
              >
                <RiAddLine className="size-4" aria-hidden />
                <span className="hidden sm:inline">New</span>
              </DropdownTrigger>
              <DropdownPopover
                aria-label="Quick create menu"
                placement="bottom end"
                variant="compact"
                className="w-52"
              >
                <DropdownGroup label="Assets">
                  <DropdownItem
                    onSelect={() => {
                      setQuickCreateOpen(false);
                      router.push("/dashboard/folders?create=1");
                    }}
                  >
                    <RiFolderAddLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                    <span>New folder</span>
                  </DropdownItem>
                  <DropdownItem
                    onSelect={() => {
                      setQuickCreateOpen(false);
                      router.push("/dashboard/assets?upload=1");
                    }}
                  >
                    <RiUploadCloud2Line className="size-4 text-foreground-icon-secondary" aria-hidden />
                    <span>Upload files</span>
                  </DropdownItem>
                </DropdownGroup>
                {shell.capabilities.canManageUsers && (
                  <>
                    <DropdownDivider />
                    <DropdownGroup label="Administration">
                      <DropdownItem
                        onSelect={() => {
                          setQuickCreateOpen(false);
                          router.push("/dashboard/users/create");
                        }}
                      >
                        <RiUserAddLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                        <span>Invite user</span>
                      </DropdownItem>
                    </DropdownGroup>
                  </>
                )}
              </DropdownPopover>
            </Dropdown>

            {/* Primary Upload CTA */}
            <Button
              size="small"
              leadingIcon={RiUploadCloud2Line}
              onClick={() => router.push("/dashboard/assets?upload=1")}
            >
              <span className="hidden sm:inline">Upload</span>
            </Button>

            {/* Theme Switcher (Light / Dark / System) */}
            <ThemeSwitcher />

            {/* Profile Dropdown */}
            <Dropdown isOpen={profileOpen} onOpenChange={setProfileOpen}>
              <DropdownTrigger
                aria-label="User profile menu"
                className="flex items-center gap-2 rounded-full border border-border-button-default bg-background-primary-default p-1 pe-2 transition-colors hover:border-border-button-hover hover:bg-background-primary-hover"
              >
                <Avatar
                  size="sm"
                  src={shell.user.avatarUrl ?? undefined}
                  initials={getInitials(shell.user.name)}
                  color="blue"
                />
                <span className="hidden max-w-28 truncate text-body-2-medium text-text-primary md:inline">
                  {shell.user.name}
                </span>
              </DropdownTrigger>
              <DropdownPopover
                aria-label="Account menu"
                placement="bottom end"
                variant="compact"
                className="w-64"
              >
                <div className="flex flex-col gap-1 px-2 py-1.5">
                  <span className="truncate text-body-2-medium text-text-primary">
                    {shell.user.name}
                  </span>
                  <span className="truncate text-caption-1-regular text-text-tertiary">
                    {shell.user.email}
                  </span>
                  <div className="pt-1">
                    <Chip variant="caption" color="blue">
                      {shell.user.primaryRole}
                    </Chip>
                  </div>
                </div>
                <DropdownDivider />
                <DropdownItem
                  onSelect={() => {
                    setProfileOpen(false);
                    router.push("/dashboard/profile");
                  }}
                >
                  <RiUserLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                  <span>My Profile</span>
                </DropdownItem>
                <DropdownItem
                  onSelect={() => {
                    setProfileOpen(false);
                    router.push("/dashboard/profile#security");
                  }}
                >
                  <RiLockPasswordLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                  <span>Password &amp; 2FA</span>
                </DropdownItem>
                <DropdownItem
                  onSelect={() => {
                    setProfileOpen(false);
                    router.push("/dashboard/settings");
                  }}
                >
                  <RiSettings3Line className="size-4 text-foreground-icon-secondary" aria-hidden />
                  <span>Settings</span>
                </DropdownItem>
                <DropdownDivider />
                <DropdownItem onSelect={handleLogoutAll}>
                  <RiShieldKeyholeLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                  <span>Logout from all devices</span>
                </DropdownItem>
                <DropdownItem onSelect={handleSignOut}>
                  <RiLogoutBoxRLine className="size-4 text-text-error-primary" aria-hidden />
                  <span className="text-text-error-primary">Sign out</span>
                </DropdownItem>
              </DropdownPopover>
            </Dropdown>
          </div>
        </header>

        {/* Main View */}
        <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6">
          {children}
        </main>
      </div>

      {/* Global Search Command Palette (Ctrl+K / Cmd+K) */}
      <GlobalSearchPalette
        isOpen={searchOpen}
        onOpenChange={(open) => dispatch(setSearchOpen(open))}
      />
    </div>
  );
}
