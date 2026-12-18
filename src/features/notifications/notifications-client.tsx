"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  RiCheckDoubleLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiNotification3Line,
  RiSettings4Line,
} from "@remixicon/react";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Switch } from "@/components/base/switch/switch";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { formatRelativeTime } from "@/utils/format";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
}

interface Preferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  onFolderAssigned: boolean;
  onFileShared: boolean;
  onAccessRequest: boolean;
  onPermissionChanged: boolean;
  onStorageThreshold: boolean;
  onUploadCompleted: boolean;
  onSecurityAlert: boolean;
}

const TYPE_CHIP: Record<string, { label: string; color: ChipColor }> = {
  FOLDER_ASSIGNED: { label: "Folder Assigned", color: "blue" },
  FILE_SHARED: { label: "File Shared", color: "purple" },
  ACCESS_REQUEST_RECEIVED: { label: "Access Request", color: "orange" },
  ACCESS_REQUEST_APPROVED: { label: "Request Approved", color: "lime" },
  ACCESS_REQUEST_REJECTED: { label: "Request Rejected", color: "rose" },
  PERMISSION_CHANGED: { label: "Permission Changed", color: "cyan" },
  STORAGE_LIMIT_APPROACHING: { label: "Storage Alert", color: "yellow" },
  UPLOAD_COMPLETED: { label: "Upload Completed", color: "lime" },
  USER_INVITED: { label: "Invitation", color: "blue" },
  SECURITY_ALERT: { label: "Security Alert", color: "rose" },
};

const PREF_ITEMS: { key: keyof Preferences; label: string; description: string }[] = [
  {
    key: "inAppEnabled",
    label: "In-app notifications",
    description: "Show real-time alerts in the header bell popover and notification center.",
  },
  {
    key: "emailEnabled",
    label: "Email notifications",
    description: "Send important security, sharing, and access alerts via SMTP email.",
  },
  {
    key: "onFolderAssigned",
    label: "Folder assignments",
    description: "Notify when a folder is assigned to your account or department.",
  },
  {
    key: "onFileShared",
    label: "Shared assets",
    description: "Notify when another user shares a file or folder directly with you.",
  },
  {
    key: "onAccessRequest",
    label: "Access requests",
    description: "Notify when requests require review or your request is approved/rejected.",
  },
  {
    key: "onPermissionChanged",
    label: "Permission updates",
    description: "Notify when your folder or file permissions are modified or revoked.",
  },
  {
    key: "onStorageThreshold",
    label: "Storage quota warnings",
    description: "Alert administrators when organization or department quotas exceed 80%.",
  },
  {
    key: "onUploadCompleted",
    label: "Upload completions",
    description: "Confirm completion of bulk uploads and new asset versions.",
  },
  {
    key: "onSecurityAlert",
    label: "Security alerts",
    description: "Alert on password resets, 2FA changes, or suspicious sign-in events.",
  },
];

export function NotificationsClient() {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = filter === "unread" ? "?unread=1" : "";
      const res = await fetch(`/api/notifications${qs}`);
      if (!res.ok) throw new Error("Failed to load notifications.");
      const data = await res.json();
      setNotifications(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
      if (data.preferences) setPrefs(data.preferences);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const markRead = async (notificationId?: string) => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        notificationId ? { notificationId } : { markAllRead: true },
      ),
    });
    if (res.ok) {
      toast.success(notificationId ? "Marked as read" : "All notifications marked as read");
      await loadData();
    }
  };

  const deleteNotifications = async (id?: string) => {
    const qs = id ? `?id=${encodeURIComponent(id)}` : "";
    const res = await fetch(`/api/notifications${qs}`, { method: "DELETE" });
    if (res.ok) {
      toast.success(id ? "Notification removed" : "Cleared read notifications");
      await loadData();
    }
  };

  const updatePref = async (key: keyof Preferences, value: boolean) => {
    if (!prefs) return;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSavingPrefs(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: { [key]: value } }),
      });
      if (!res.ok) {
        setPrefs(prefs);
        toast.error("Failed to save preference.");
      }
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notifications"
        description="Stay informed on folder assignments, access requests, sharing activity, and security alerts."
        badge={
          <Chip variant="caption" color={unreadCount > 0 ? "blue" : "soft"}>
            {unreadCount} unread
          </Chip>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiCheckDoubleLine}
              onClick={() => void markRead()}
              disabled={unreadCount === 0}
            >
              Mark all read
            </Button>
            <Button
              variant="ghost"
              size="small"
              leadingIcon={RiDeleteBinLine}
              onClick={() => void deleteNotifications()}
            >
              Clear read
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <SegmentedControl
              selectedKeys={new Set([filter])}
              onSelectionChange={(keys) => {
                const first = Array.from(keys)[0];
                if (first === "all" || first === "unread") setFilter(first);
              }}
              aria-label="Filter notifications"
            >
              <SegmentedControlItem id="all">All</SegmentedControlItem>
              <SegmentedControlItem id="unread">Unread ({unreadCount})</SegmentedControlItem>
            </SegmentedControl>
          </div>

          <div className="overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default">
            {loading ? (
              <div className="flex flex-col gap-3 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 w-full rounded-2xl" />
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={RiNotification3Line}
                  title={filter === "unread" ? "No unread notifications" : "You're all caught up"}
                  description="New assignments, sharing invitations, and alerts will appear here."
                />
              </div>
            ) : (
              <ul className="divide-y divide-border-table">
                {notifications.map((item) => {
                  const badge = TYPE_CHIP[item.type] ?? {
                    label: item.type.replaceAll("_", " "),
                    color: "neutral" as ChipColor,
                  };
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-2 p-4 transition-colors hover:bg-background-secondary-hover sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span
                          className={`mt-1.5 size-2 shrink-0 rounded-full ${
                            item.isRead ? "bg-background-tertiary-default" : "bg-accent-500"
                          }`}
                          aria-hidden="true"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-body-medium text-text-primary">
                              {item.title}
                            </span>
                            <Chip variant="subtle" color={badge.color}>
                              {badge.label}
                            </Chip>
                            <span className="text-caption-1-regular text-text-tertiary">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="text-body-regular text-text-secondary">
                            {item.message}
                          </p>
                          {item.linkUrl && (
                            <div className="pt-1">
                              <Link
                                href={item.linkUrl}
                                className="text-caption-1-semibold text-accent-500 hover:underline"
                              >
                                View resource
                              </Link>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                        {!item.isRead && (
                          <Button
                            variant="ghost"
                            size="xs"
                            iconOnly
                            leadingIcon={RiCheckLine}
                            aria-label="Mark as read"
                            onClick={() => void markRead(item.id)}
                          />
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          iconOnly
                          leadingIcon={RiDeleteBinLine}
                          aria-label="Delete notification"
                          onClick={() => void deleteNotifications(item.id)}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <aside className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <div className="flex items-center justify-between gap-2 border-b border-separator-border pb-3">
            <div className="flex items-center gap-2">
              <RiSettings4Line className="size-4 text-foreground-icon-secondary" aria-hidden="true" />
              <h2 className="text-headline-medium text-text-primary">Preferences</h2>
            </div>
            {savingPrefs && (
              <span className="text-caption-1-regular text-text-tertiary">Saving...</span>
            )}
          </div>

          {prefs ? (
            <div className="flex flex-col gap-4">
              {PREF_ITEMS.map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-medium text-text-primary">{item.label}</span>
                    <span className="text-caption-1-regular text-text-tertiary">
                      {item.description}
                    </span>
                  </div>
                  <Switch
                    size="sm"
                    isSelected={prefs[item.key]}
                    onChange={(v) => void updatePref(item.key, v)}
                    aria-label={item.label}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-xl" />
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
