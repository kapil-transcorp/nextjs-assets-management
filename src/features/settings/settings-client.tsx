"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import {
  RiCheckLine,
  RiLayoutGridLine,
  RiMailSendLine,
  RiPaletteLine,
  RiRefreshLine,
  RiSaveLine,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { Switch } from "@/components/base/switch/switch";
import { toast } from "@/components/base/toast/toast";
import {
  ACCENT_HUES,
  TAILWIND_RAMPS,
  accentSeedHex,
  applyAccent,
  type AccentHue,
} from "@/components/application/theme/accent";
import { useAccentSelection } from "@/components/application/theme/use-accent-selection";
import { ThemeSegmentedControl } from "@/components/shared/theme-switcher";
import { DEFAULT_ALLOWED_EXTENSIONS } from "@/config/constants";
import { SettingsShell } from "@/features/settings/settings-shell";
import { cx } from "@/utils/cx";

export interface SettingsSnapshot {
  general: {
    appName: string;
    organizationName: string;
    logoUrl: string | null;
    faviconUrl: string | null;
    timeZone: string;
    dateFormat: string;
    language: string;
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
  };
  storage: {
    activeProvider: "local" | "s3";
    maxUploadSizeMb: number;
    trashRetentionDays: number;
    allowedExtensions: string[];
  };
  security?: {
    minPasswordLength: number;
    requireComplexity: boolean;
    sessionDurationSeconds: number;
    maxLoginAttempts: number;
    lockoutMinutes: number;
    requireTwoFactorForAdmins: boolean;
    externalSharingEnabled: boolean;
    defaultShareExpiryDays: number;
  };
  email?: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    hasPassword: boolean;
    fromName: string;
    fromEmail: string;
  };
}

const FEATURED_ACCENTS: { hue: AccentHue; label: string }[] = [
  { hue: "blue", label: "Blue (Default)" },
  { hue: "indigo", label: "Indigo" },
  { hue: "violet", label: "Violet" },
  { hue: "purple", label: "Purple" },
  { hue: "pink", label: "Pink" },
  { hue: "rose", label: "Rose" },
  { hue: "red", label: "Crimson" },
  { hue: "orange", label: "Orange" },
  { hue: "amber", label: "Amber" },
  { hue: "emerald", label: "Emerald" },
  { hue: "teal", label: "Teal" },
  { hue: "cyan", label: "Cyan" },
];

const DEFAULT_WIDGETS = {
  kpis: true,
  charts: true,
  quickActions: true,
  activity: true,
};

function emitPrefsChanged() {
  window.dispatchEvent(new CustomEvent("asset-dam:prefs-change"));
}

function useLocalPref(key: string, fallback: string) {
  return useSyncExternalStore(
    (cb) => {
      const h = () => cb();
      window.addEventListener("asset-dam:prefs-change", h);
      window.addEventListener("storage", h);
      return () => {
        window.removeEventListener("asset-dam:prefs-change", h);
        window.removeEventListener("storage", h);
      };
    },
    () => window.localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
}

export function GeneralSettingsClient({
  initial,
  isSuperAdmin,
}: {
  initial: SettingsSnapshot;
  isSuperAdmin: boolean;
}) {
  const accentSelection = useAccentSelection();
  const activeHue =
    accentSelection?.kind === "preset"
      ? accentSelection.hue
      : accentSelection?.kind === "custom"
        ? "custom"
        : "blue";
  const [customHex, setCustomHex] = useState(() =>
    accentSeedHex(accentSelection),
  );

  const sidebarCompact =
    useLocalPref("asset-dam:sidebar-collapsed", "false") === "true";
  const sidebarStyle = useLocalPref("asset-dam:sidebar-style", "floating");
  const density = useLocalPref("asset-dam:density", "comfortable");
  const reducedMotion =
    useLocalPref("asset-dam:reduced-motion", "false") === "true";
  const widgetsRaw = useLocalPref(
    "asset-dam:overview-widgets",
    JSON.stringify(DEFAULT_WIDGETS),
  );

  const widgets = (() => {
    try {
      return {
        ...DEFAULT_WIDGETS,
        ...(JSON.parse(widgetsRaw) as Partial<typeof DEFAULT_WIDGETS>),
      };
    } catch {
      return DEFAULT_WIDGETS;
    }
  })();

  const [appName, setAppName] = useState(initial.general.appName);
  const organizationName = initial.general.organizationName;
  const [logoUrl, setLogoUrl] = useState(initial.general.logoUrl ?? "");
  const [faviconUrl, setFaviconUrl] = useState(initial.general.faviconUrl ?? "");
  const [timeZone, setTimeZone] = useState(initial.general.timeZone);
  const [dateFormat, setDateFormat] = useState(initial.general.dateFormat);
  const [language, setLanguage] = useState(initial.general.language);
  const [maintenanceMode, setMaintenanceMode] = useState(
    Boolean(initial.general.maintenanceMode),
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    initial.general.maintenanceMessage ??
      "Scheduled system maintenance is underway. Standard user access will resume shortly.",
  );
  const [saving, setSaving] = useState(false);

  const updateLocalPref = (key: string, value: string, msg?: string) => {
    window.localStorage.setItem(key, value);
    if (key === "asset-dam:reduced-motion") {
      if (value === "true") {
        document.documentElement.setAttribute("data-reduced-motion", "true");
      } else {
        document.documentElement.removeAttribute("data-reduced-motion");
      }
    }
    if (key === "asset-dam:density") {
      if (value === "compact") {
        document.documentElement.setAttribute("data-density", "compact");
      } else {
        document.documentElement.removeAttribute("data-density");
      }
    }
    emitPrefsChanged();
    if (msg) toast.success(msg);
  };

  const toggleWidget = (field: keyof typeof DEFAULT_WIDGETS, checked: boolean) => {
    const next = { ...widgets, [field]: checked };
    updateLocalPref(
      "asset-dam:overview-widgets",
      JSON.stringify(next),
      "Overview layout updated",
    );
  };

  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "general",
          appName,
          organizationName,
          logoUrl: logoUrl || null,
          faviconUrl: faviconUrl || null,
          timeZone,
          dateFormat,
          language,
          maintenanceMode,
          maintenanceMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update settings.");
      toast.success("Application settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsShell
      title="Settings"
      description="Customize dashboard accent colors, theme mode, layout density, overview widgets, branding, and regional formatting."
      isSuperAdmin={isSuperAdmin}
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Appearance & Accent Color Studio */}
        <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-headline-medium text-text-primary">
                <RiPaletteLine className="size-4.5 text-accent-500" aria-hidden />
                Theme &amp; Dashboard Colors
              </h2>
              <p className="text-body-regular text-text-secondary">
                Re-tint primary buttons, sidebar highlights, tabs, switches, and focus rings across light &amp; dark modes.
              </p>
            </div>
            {activeHue !== "blue" && (
              <Button
                variant="ghost"
                size="xs"
                leadingIcon={RiRefreshLine}
                onClick={() => {
                  applyAccent(null);
                  setCustomHex("#2b7fff");
                  toast.success("Accent color reset to default Blue");
                }}
              >
                Reset
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-body-medium text-text-primary">Color Mode</span>
            <ThemeSegmentedControl />
          </div>

          <div className="flex flex-col gap-2.5 border-t border-separator-border pt-4">
            <div className="flex items-center justify-between">
              <span className="text-body-medium text-text-primary">
                Dashboard Accent Color
              </span>
              <Chip variant="caption" color="soft">
                {activeHue === "custom"
                  ? accentSeedHex(accentSelection)
                  : activeHue}
              </Chip>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {FEATURED_ACCENTS.map(({ hue, label }) => {
                const selected = activeHue === hue;
                return (
                  <button
                    key={hue}
                    type="button"
                    onClick={() => {
                      applyAccent({ kind: "preset", hue });
                      const hex = accentSeedHex({ kind: "preset", hue });
                      setCustomHex(hex);
                      toast.success(`Accent updated to ${label}`);
                    }}
                    className={cx(
                      "flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-start text-caption-1-medium transition-colors",
                      selected
                        ? "border-accent-500 bg-accent-500/15 text-text-primary ring-1 ring-accent-500/40"
                        : "border-border-button-default bg-background-secondary-default text-text-secondary hover:border-border-button-hover hover:text-text-primary",
                    )}
                  >
                    <span
                      className="size-3.5 shrink-0 rounded-full"
                      style={{ backgroundColor: TAILWIND_RAMPS[hue][500] }}
                    />
                    <span className="truncate">{label.replace(" (Default)", "")}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-1 flex flex-wrap items-end gap-3 rounded-2xl border border-separator-border bg-background-secondary-default p-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="custom-accent-picker"
                  className="text-caption-1-medium text-text-secondary"
                >
                  Custom Brand Hex
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="custom-accent-picker"
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(customHex) ? customHex : "#2b7fff"}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setCustomHex(hex);
                      applyAccent({ kind: "custom", hex });
                    }}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-border-button-default bg-background-primary-default p-0.5"
                  />
                  <Input
                    aria-label="Custom accent hex"
                    value={customHex}
                    onChange={(val) => {
                      setCustomHex(val);
                      if (/^#[0-9a-f]{6}$/i.test(val.trim())) {
                        applyAccent({ kind: "custom", hex: val.trim() });
                      }
                    }}
                    placeholder="#2b7fff"
                    className="w-32"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["lime", "green", "sky", "fuchsia"] as AccentHue[]).map((h) =>
                  ACCENT_HUES.includes(h) ? (
                    <button
                      key={h}
                      type="button"
                      aria-label={`Use ${h} accent`}
                      onClick={() => {
                        applyAccent({ kind: "preset", hue: h });
                        setCustomHex(accentSeedHex({ kind: "preset", hue: h }));
                      }}
                      className="size-6 cursor-pointer rounded-full border border-border-button-default transition-transform hover:scale-110"
                      style={{ backgroundColor: TAILWIND_RAMPS[h][500] }}
                    />
                  ) : null,
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Layout, Density, Accessibility & Overview Widgets */}
        <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
          <div>
            <h2 className="flex items-center gap-2 text-headline-medium text-text-primary">
              <RiLayoutGridLine className="size-4.5 text-accent-500" aria-hidden />
              Layout &amp; Dashboard Preferences
            </h2>
            <p className="text-body-regular text-text-secondary">
              Control sidebar style, table density, reduced motion, and Overview page modules.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-body-medium text-text-primary">Sidebar Presentation</p>
                <p className="text-caption-1-regular text-text-tertiary">
                  Switch between a floating card sidebar or flush edge-docked sidebar.
                </p>
              </div>
              <SegmentedControl
                aria-label="Sidebar style"
                selectedKeys={[sidebarStyle]}
                onSelectionChange={(keys) => {
                  const next = [...(keys as Set<string>)][0];
                  if (next === "floating" || next === "docked") {
                    updateLocalPref(
                      "asset-dam:sidebar-style",
                      next,
                      `Sidebar set to ${next}`,
                    );
                  }
                }}
              >
                <SegmentedControlItem id="floating">Floating</SegmentedControlItem>
                <SegmentedControlItem id="docked">Docked</SegmentedControlItem>
              </SegmentedControl>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator-border pt-3">
              <div>
                <p className="text-body-medium text-text-primary">Interface Density</p>
                <p className="text-caption-1-regular text-text-tertiary">
                  Adjust data table row padding for dense or relaxed scanning.
                </p>
              </div>
              <SegmentedControl
                aria-label="Interface density"
                selectedKeys={[density]}
                onSelectionChange={(keys) => {
                  const next = [...(keys as Set<string>)][0];
                  if (next === "comfortable" || next === "compact") {
                    updateLocalPref(
                      "asset-dam:density",
                      next,
                      `Density set to ${next}`,
                    );
                  }
                }}
              >
                <SegmentedControlItem id="comfortable">Comfortable</SegmentedControlItem>
                <SegmentedControlItem id="compact">Compact</SegmentedControlItem>
              </SegmentedControl>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-separator-border pt-3">
              <div>
                <p className="text-body-medium text-text-primary">
                  Default compact sidebar
                </p>
                <p className="text-caption-1-regular text-text-tertiary">
                  Start desktop navigation collapsed to icon-only mode.
                </p>
              </div>
              <Switch
                isSelected={sidebarCompact}
                onChange={(c) =>
                  updateLocalPref(
                    "asset-dam:sidebar-collapsed",
                    c ? "true" : "false",
                    "Sidebar preference saved",
                  )
                }
                aria-label="Default compact sidebar"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-separator-border pt-3">
              <div>
                <p className="text-body-medium text-text-primary">Reduced Motion</p>
                <p className="text-caption-1-regular text-text-tertiary">
                  Minimize UI transitions and motion effects across dialogs and views.
                </p>
              </div>
              <Switch
                isSelected={reducedMotion}
                onChange={(c) =>
                  updateLocalPref(
                    "asset-dam:reduced-motion",
                    c ? "true" : "false",
                    c ? "Reduced motion enabled" : "Standard motion restored",
                  )
                }
                aria-label="Reduced motion"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-separator-border pt-4">
            <span className="text-body-medium text-text-primary">
              Overview Page Sections
            </span>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl bg-background-secondary-default px-3 py-2">
                <span className="text-body-2-medium text-text-primary">KPI Stat Cards</span>
                <Switch
                  size="sm"
                  isSelected={widgets.kpis}
                  onChange={(c) => toggleWidget("kpis", c)}
                  aria-label="Show KPI stat cards"
                />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-background-secondary-default px-3 py-2">
                <span className="text-body-2-medium text-text-primary">Quick Actions</span>
                <Switch
                  size="sm"
                  isSelected={widgets.quickActions}
                  onChange={(c) => toggleWidget("quickActions", c)}
                  aria-label="Show quick actions"
                />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-background-secondary-default px-3 py-2">
                <span className="text-body-2-medium text-text-primary">Analytics Charts</span>
                <Switch
                  size="sm"
                  isSelected={widgets.charts}
                  onChange={(c) => toggleWidget("charts", c)}
                  aria-label="Show analytics charts"
                />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-background-secondary-default px-3 py-2">
                <span className="text-body-2-medium text-text-primary">Activity Panels</span>
                <Switch
                  size="sm"
                  isSelected={widgets.activity}
                  onChange={(c) => toggleWidget("activity", c)}
                  aria-label="Show activity panels"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Application Branding, Localization & Maintenance Mode */}
        <form
          onSubmit={handleSaveGeneral}
          className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 lg:col-span-2"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-headline-medium text-text-primary">
                Application Branding &amp; Localization
              </h2>
              <p className="text-body-regular text-text-secondary">
                Configurable identity, timezone, date formatting, and maintenance mode controls.
              </p>
            </div>
            {!isSuperAdmin && (
              <Chip variant="caption" color="neutral">
                Read-only
              </Chip>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Application Name"
              value={appName}
              onChange={setAppName}
              isDisabled={!isSuperAdmin}
              isRequired
            />
            <Input
              label="Logo Path or URL"
              placeholder="/branding/logo.svg"
              value={logoUrl}
              onChange={setLogoUrl}
              isDisabled={!isSuperAdmin}
            />
            <Input
              label="Favicon Path or URL"
              placeholder="/branding/favicon.ico"
              value={faviconUrl}
              onChange={setFaviconUrl}
              isDisabled={!isSuperAdmin}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label="Time Zone"
              selectedKey={timeZone}
              onSelectionChange={(k) => setTimeZone(String(k))}
              isDisabled={!isSuperAdmin}
              triggerClassName="w-full"
            >
              <SelectItem id="UTC" textValue="UTC">UTC</SelectItem>
              <SelectItem id="America/New_York" textValue="America/New_York">
                America/New_York (EST/EDT)
              </SelectItem>
              <SelectItem id="America/Los_Angeles" textValue="America/Los_Angeles">
                America/Los_Angeles (PST/PDT)
              </SelectItem>
              <SelectItem id="Europe/London" textValue="Europe/London">
                Europe/London (GMT/BST)
              </SelectItem>
              <SelectItem id="Asia/Kolkata" textValue="Asia/Kolkata">
                Asia/Kolkata (IST)
              </SelectItem>
              <SelectItem id="Asia/Singapore" textValue="Asia/Singapore">
                Asia/Singapore (SGT)
              </SelectItem>
              <SelectItem id="Asia/Tokyo" textValue="Asia/Tokyo">
                Asia/Tokyo (JST)
              </SelectItem>
            </Select>

            <Select
              label="Date Format"
              selectedKey={dateFormat}
              onSelectionChange={(k) => setDateFormat(String(k))}
              isDisabled={!isSuperAdmin}
              triggerClassName="w-full"
            >
              <SelectItem id="MMM d, yyyy" textValue="MMM d, yyyy">
                MMM d, yyyy
              </SelectItem>
              <SelectItem id="dd/MM/yyyy" textValue="dd/MM/yyyy">
                dd/MM/yyyy
              </SelectItem>
              <SelectItem id="MM/dd/yyyy" textValue="MM/dd/yyyy">
                MM/dd/yyyy
              </SelectItem>
              <SelectItem id="yyyy-MM-dd" textValue="yyyy-MM-dd">
                yyyy-MM-dd
              </SelectItem>
            </Select>

            <Select
              label="Language"
              selectedKey={language}
              onSelectionChange={(k) => setLanguage(String(k))}
              isDisabled={!isSuperAdmin}
              triggerClassName="w-full"
            >
              <SelectItem id="en-US" textValue="English (US)">
                English (US)
              </SelectItem>
              <SelectItem id="en-GB" textValue="English (UK)">
                English (UK)
              </SelectItem>
            </Select>
          </div>

          {isSuperAdmin && (
            <>
              <div className="flex flex-col gap-3 rounded-2xl border border-separator-border bg-background-secondary-default p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-medium text-text-primary">
                      Maintenance Mode
                    </span>
                    <span className="text-caption-1-regular text-text-tertiary">
                      Blocks standard users with HTTP 503 while Admins and Super Admins retain full portal access.
                    </span>
                  </div>
                  <Switch
                    isSelected={maintenanceMode}
                    onChange={setMaintenanceMode}
                    aria-label="Enable maintenance mode"
                  />
                </div>
                {maintenanceMode && (
                  <Input
                    label="Maintenance Notice"
                    value={maintenanceMessage}
                    onChange={setMaintenanceMessage}
                  />
                )}
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  leadingIcon={RiSaveLine}
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Branding & Regional Settings"}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>
    </SettingsShell>
  );
}

export function AssetPoliciesSettingsClient({
  initial,
}: {
  initial: SettingsSnapshot;
}) {
  const [maxUploadSizeMb, setMaxUploadSizeMb] = useState(
    String(initial.storage.maxUploadSizeMb),
  );
  const [trashRetentionDays, setTrashRetentionDays] = useState(
    String(initial.storage.trashRetentionDays),
  );
  const [extensionsCsv, setExtensionsCsv] = useState(
    initial.storage.allowedExtensions.join(", "),
  );
  const [saving, setSaving] = useState(false);

  const parsedExtensions = extensionsCsv
    .split(",")
    .map((s) => s.trim().replace(/^\./, "").toLowerCase())
    .filter(Boolean);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "storage",
          activeProvider: initial.storage.activeProvider,
          maxUploadSizeMb: Number(maxUploadSizeMb) || 100,
          trashRetentionDays: Number(trashRetentionDays) || 30,
          allowedExtensions:
            parsedExtensions.length > 0
              ? parsedExtensions
              : [...DEFAULT_ALLOWED_EXTENSIONS],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update asset policies.");
      toast.success("Upload & asset policies saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save policies.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsShell
      title="Upload & Asset Policies"
      description="Configure upload size limits, Trash auto-purge retention window, and permitted file extension allowlists."
      isSuperAdmin={true}
    >
      <form
        onSubmit={handleSave}
        className="flex max-w-3xl flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Maximum Single File Upload (MB)"
            type="number"
            value={maxUploadSizeMb}
            onChange={setMaxUploadSizeMb}
            isRequired
          />
          <Input
            label="Trash Auto-Purge Retention (Days)"
            type="number"
            value={trashRetentionDays}
            onChange={setTrashRetentionDays}
            isRequired
          />
        </div>

        <div className="flex flex-col gap-2">
          <Input
            label="Allowed File Extensions (comma-separated)"
            value={extensionsCsv}
            onChange={setExtensionsCsv}
            hint="Executable binaries (.exe, .sh, .bat, .js, .html) remain permanently blocked."
            isRequired
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() =>
                setExtensionsCsv(
                  "pdf, doc, docx, xls, xlsx, ppt, pptx, csv, txt",
                )
              }
            >
              Documents Only
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() =>
                setExtensionsCsv(
                  "pdf, jpg, jpeg, png, webp, svg, gif, doc, docx, xls, xlsx, ppt, pptx, csv, txt, zip",
                )
              }
            >
              Docs + Images + ZIP
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() =>
                setExtensionsCsv(DEFAULT_ALLOWED_EXTENSIONS.join(", "))
              }
            >
              Reset All Defaults
            </Button>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {parsedExtensions.map((ext) => (
              <Chip key={ext} variant="caption" color="soft">
                .{ext}
              </Chip>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            variant="primary"
            leadingIcon={RiSaveLine}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save Asset Policies"}
          </Button>
        </div>
      </form>
    </SettingsShell>
  );
}

export function SecuritySettingsClient({ initial }: { initial: SettingsSnapshot }) {
  const sec = initial.security!;
  const [minPasswordLength, setMinPasswordLength] = useState(
    String(sec.minPasswordLength),
  );
  const [requireComplexity, setRequireComplexity] = useState(sec.requireComplexity);
  const [sessionDurationHours, setSessionDurationHours] = useState(
    String(Math.max(1, Math.round(sec.sessionDurationSeconds / 3600))),
  );
  const [maxLoginAttempts, setMaxLoginAttempts] = useState(String(sec.maxLoginAttempts));
  const [lockoutMinutes, setLockoutMinutes] = useState(String(sec.lockoutMinutes));
  const [requireTwoFactorForAdmins, setRequireTwoFactorForAdmins] = useState(
    sec.requireTwoFactorForAdmins,
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "security",
          minPasswordLength: Number(minPasswordLength) || 10,
          requireComplexity,
          sessionDurationSeconds: (Number(sessionDurationHours) || 8) * 3600,
          maxLoginAttempts: Number(maxLoginAttempts) || 5,
          lockoutMinutes: Number(lockoutMinutes) || 15,
          requireTwoFactorForAdmins,
          externalSharingEnabled: false,
          defaultShareExpiryDays: 7,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update security policy.");
      toast.success("Security policy updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save security policy.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsShell
      title="Security Settings"
      description="Enforce authentication hardness, session lifetimes, lockout thresholds, and two-factor requirements."
      isSuperAdmin={true}
    >
      <form
        onSubmit={handleSave}
        className="flex max-w-3xl flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Minimum Password Length"
            type="number"
            value={minPasswordLength}
            onChange={setMinPasswordLength}
            isRequired
          />
          <Input
            label="Session Duration (Hours)"
            type="number"
            value={sessionDurationHours}
            onChange={setSessionDurationHours}
            isRequired
          />
          <Input
            label="Max Failed Login Attempts"
            type="number"
            value={maxLoginAttempts}
            onChange={setMaxLoginAttempts}
            isRequired
          />
          <Input
            label="Lockout Window (Minutes)"
            type="number"
            value={lockoutMinutes}
            onChange={setLockoutMinutes}
            isRequired
          />
        </div>

        <div className="flex flex-col gap-4 border-t border-separator-border pt-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <span className="text-body-medium text-text-primary">
                Require password complexity
              </span>
              <span className="text-caption-1-regular text-text-tertiary">
                Require uppercase, lowercase, digits, and special characters.
              </span>
            </div>
            <Switch
              isSelected={requireComplexity}
              onChange={setRequireComplexity}
              aria-label="Require password complexity"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <span className="text-body-medium text-text-primary">
                Enforce 2FA for Admins &amp; Super Admins
              </span>
              <span className="text-caption-1-regular text-text-tertiary">
                Require TOTP two-factor authentication for privileged accounts.
              </span>
            </div>
            <Switch
              isSelected={requireTwoFactorForAdmins}
              onChange={setRequireTwoFactorForAdmins}
              aria-label="Enforce 2FA for Admins"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            variant="primary"
            leadingIcon={RiSaveLine}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save Security Policy"}
          </Button>
        </div>
      </form>
    </SettingsShell>
  );
}

export function EmailSettingsClient({ initial }: { initial: SettingsSnapshot }) {
  const em = initial.email!;
  const [host, setHost] = useState(em.host);
  const [port, setPort] = useState(String(em.port));
  const [secure, setSecure] = useState(em.secure);
  const [user, setUser] = useState(em.user);
  const [pass, setPass] = useState("");
  const [hasPassword, setHasPassword] = useState(em.hasPassword);
  const [fromName, setFromName] = useState(em.fromName);
  const [fromEmail, setFromEmail] = useState(em.fromEmail);
  const [testEmail, setTestEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const applyPreset = (preset: "gmail" | "m365" | "ses" | "mailpit") => {
    if (preset === "gmail") {
      setHost("smtp.gmail.com");
      setPort("587");
      setSecure(false);
    } else if (preset === "m365") {
      setHost("smtp.office365.com");
      setPort("587");
      setSecure(false);
    } else if (preset === "ses") {
      setHost("email-smtp.us-east-1.amazonaws.com");
      setPort("587");
      setSecure(false);
    } else {
      setHost("127.0.0.1");
      setPort("1025");
      setSecure(false);
    }
    toast.success("SMTP host preset applied");
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "email",
          host,
          port: Number(port) || 587,
          secure,
          user,
          ...(pass ? { pass } : {}),
          fromName,
          fromEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update SMTP settings.");
      setPass("");
      setHasPassword(Boolean(data.email?.hasPassword));
      toast.success("SMTP settings saved securely");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save SMTP settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!testEmail.trim()) return;
    setTesting(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toEmail: testEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Test email failed.");
      toast.success(data.message || "Test email delivered");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test email failed.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <SettingsShell
      title="Email & SMTP Settings"
      description="Configure outbound transactional email delivery for user invitations and password resets."
      isSuperAdmin={true}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSave}
          className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-caption-1-medium text-text-secondary">Quick presets:</span>
            <Button type="button" variant="secondary" size="xs" onClick={() => applyPreset("gmail")}>
              Gmail / Workspace
            </Button>
            <Button type="button" variant="secondary" size="xs" onClick={() => applyPreset("m365")}>
              Microsoft 365
            </Button>
            <Button type="button" variant="secondary" size="xs" onClick={() => applyPreset("ses")}>
              Amazon SES
            </Button>
            <Button type="button" variant="secondary" size="xs" onClick={() => applyPreset("mailpit")}>
              Local Dev (1025)
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="SMTP Host"
                placeholder="smtp.company.com"
                value={host}
                onChange={setHost}
                isRequired
              />
            </div>
            <Input
              label="SMTP Port"
              type="number"
              value={port}
              onChange={setPort}
              isRequired
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="SMTP Username"
              placeholder="mailer@company.com"
              value={user}
              onChange={setUser}
            />
            <Input
              label="SMTP Password"
              type="password"
              placeholder={
                hasPassword
                  ? "•••••••• (stored encrypted; leave blank to keep)"
                  : "Enter SMTP password"
              }
              value={pass}
              onChange={setPass}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Sender Name"
              value={fromName}
              onChange={setFromName}
              isRequired
            />
            <Input
              label="Sender Email"
              type="email"
              value={fromEmail}
              onChange={setFromEmail}
              isRequired
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-separator-border pt-4">
            <div className="flex flex-col">
              <span className="text-body-medium text-text-primary">
                Use implicit TLS / SSL
              </span>
              <span className="text-caption-1-regular text-text-tertiary">
                Enable for port 465; leave off for STARTTLS on port 587.
              </span>
            </div>
            <Switch
              isSelected={secure}
              onChange={setSecure}
              aria-label="Use implicit TLS"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {hasPassword ? (
              <Chip variant="subtle" color="lime">
                Encrypted secret stored
              </Chip>
            ) : (
              <span />
            )}
            <Button
              type="submit"
              variant="primary"
              leadingIcon={RiCheckLine}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save SMTP Configuration"}
            </Button>
          </div>
        </form>

        <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
          <div>
            <h2 className="text-headline-medium text-text-primary">Send Test Email</h2>
            <p className="text-body-regular text-text-secondary">
              Verify saved SMTP credentials and firewall connectivity.
            </p>
          </div>
          <Input
            label="Recipient Email"
            type="email"
            placeholder="admin@company.com"
            value={testEmail}
            onChange={setTestEmail}
          />
          <Button
            variant="secondary"
            leadingIcon={RiMailSendLine}
            disabled={testing || !testEmail.trim()}
            onClick={() => void handleTest()}
          >
            {testing ? "Sending..." : "Send Test Message"}
          </Button>
        </section>
      </div>
    </SettingsShell>
  );
}
