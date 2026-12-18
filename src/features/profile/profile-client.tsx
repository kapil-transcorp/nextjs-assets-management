"use client";

import { useState, type FormEvent } from "react";
import { signOut } from "next-auth/react";
import {
  RiCheckLine,
  RiKey2Line,
  RiLogoutBoxRLine,
  RiQrCodeLine,
  RiSaveLine,
  RiShieldCheckLine,
  RiShieldKeyholeLine,
} from "@remixicon/react";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { AlertDialog } from "@/components/base/modal/modal";
import { Switch } from "@/components/base/switch/switch";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";
import { ThemeSegmentedControl } from "@/components/shared/theme-switcher";
import { formatDate } from "@/utils/format";

export interface ProfileData {
  id: string;
  name: string;
  email: string;
  employeeId: string | null;
  phoneNumber: string | null;
  designation: string | null;
  avatarUrl: string | null;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: string[];
  departments: string[];
}

export function ProfileClient({ initial }: { initial: ProfileData }) {
  const [name, setName] = useState(initial.name);
  const [designation, setDesignation] = useState(initial.designation ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [logoutAllOnChange, setLogoutAllOnChange] = useState(true);
  const [savingPassword, setSavingPassword] = useState(false);

  const [twoFactorEnabled, setTwoFactorEnabled] = useState(initial.twoFactorEnabled);
  const [setupQr, setSetupQr] = useState<string | null>(null);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          designation: designation || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update profile.");
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          logoutAllDevices: logoutAllOnChange,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to change password.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success(data.message || "Password changed");
      if (logoutAllOnChange) {
        await signOut({ callbackUrl: "/login" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to change password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleBegin2FA = async () => {
    setTwoFaBusy(true);
    try {
      const res = await fetch("/api/auth/2fa");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to initialize 2FA setup.");
      setSetupQr(data.qrDataUrl);
      setSetupSecret(data.secret);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to initialize 2FA.");
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleVerifyEnable2FA = async (e: FormEvent) => {
    e.preventDefault();
    if (!setupSecret) return;
    setTwoFaBusy(true);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: setupSecret, code: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid authenticator code.");
      setTwoFactorEnabled(true);
      setSetupQr(null);
      setSetupSecret(null);
      setOtpCode("");
      toast.success("Two-factor authentication enabled");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "2FA verification failed.");
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable2FA = async (e: FormEvent) => {
    e.preventDefault();
    setTwoFaBusy(true);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disablePassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to disable 2FA.");
      setTwoFactorEnabled(false);
      setDisablePassword("");
      toast.success("Two-factor authentication disabled");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to disable 2FA.");
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleLogoutAllDevices = async () => {
    const res = await fetch("/api/auth/logout-all", { method: "POST" });
    if (res.ok) {
      toast.success("All active sessions revoked");
      await signOut({ callbackUrl: "/login" });
    } else {
      toast.error("Failed to revoke sessions");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="My Profile & Security"
        description="Manage your identity details, password, two-factor authentication, and active sessions."
        actions={
          <Button
            variant="danger"
            size="small"
            leadingIcon={RiLogoutBoxRLine}
            onClick={() => setRevokeDialogOpen(true)}
          >
            Sign out all devices
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
        <div className="flex items-center gap-4">
          <Avatar
            size="lg"
            alt={initial.name}
            initials={initial.name
              .split(" ")
              .map((p) => p[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
            src={initial.avatarUrl ?? undefined}
          />
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-title-2-medium text-text-primary">{name}</h2>
              {initial.roles.map((r) => (
                <Chip key={r} variant="subtle" color="blue">
                  {r}
                </Chip>
              ))}
            </div>
            <p className="text-body-regular text-text-secondary">
              <bdi>{initial.email}</bdi>
            </p>
            <p className="text-caption-1-regular text-text-tertiary">
              Last sign-in: {formatDate(initial.lastLoginAt, { includeTime: true })}
            </p>
          </div>
        </div>

        <ThemeSegmentedControl />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6"
        >
          <h3 className="text-headline-medium text-text-primary">Profile Details</h3>
          <Input label="Full Name" value={name} onChange={setName} isRequired />
          <Input
            label="Designation / Title"
            value={designation}
            onChange={setDesignation}
          />
          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              variant="primary"
              leadingIcon={RiSaveLine}
              disabled={savingProfile}
            >
              {savingProfile ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6"
        >
          <div className="flex items-center gap-2">
            <RiKey2Line className="size-4 text-foreground-icon-secondary" aria-hidden="true" />
            <h3 className="text-headline-medium text-text-primary">Change Password</h3>
          </div>
          <Input
            label="Current Password"
            type="password"
            value={currentPassword}
            onChange={setCurrentPassword}
            isRequired
          />
          <Input
            label="New Password"
            type="password"
            value={newPassword}
            onChange={setNewPassword}
            hint="Minimum 10 characters with uppercase, lowercase, digit, and special symbol."
            isRequired
          />
          <Input
            label="Confirm New Password"
            type="password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            isRequired
          />
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-caption-1-regular text-text-secondary">
              Revoke all active sessions after update
            </span>
            <Switch
              size="sm"
              isSelected={logoutAllOnChange}
              onChange={setLogoutAllOnChange}
              aria-label="Revoke all sessions after password change"
            />
          </div>
          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              variant="primary"
              leadingIcon={RiCheckLine}
              disabled={savingPassword}
            >
              {savingPassword ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </form>

        <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <RiShieldKeyholeLine
                className="size-5 text-foreground-icon-secondary"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-headline-medium text-text-primary">
                  Two-Factor Authentication (TOTP)
                </h3>
                <p className="text-body-regular text-text-secondary">
                  Protect your enterprise account with an authenticator app code at sign-in.
                </p>
              </div>
            </div>
            <Chip
              variant="subtle"
              color={twoFactorEnabled ? "lime" : "neutral"}
            >
              {twoFactorEnabled ? "Enabled" : "Not Enabled"}
            </Chip>
          </div>

          {twoFactorEnabled ? (
            <form
              onSubmit={handleDisable2FA}
              className="flex flex-wrap items-end gap-3 border-t border-separator-border pt-4"
            >
              <div className="min-w-64 flex-1">
                <Input
                  label="Confirm password to disable 2FA"
                  type="password"
                  value={disablePassword}
                  onChange={setDisablePassword}
                  isRequired
                />
              </div>
              <Button type="submit" variant="danger" disabled={twoFaBusy}>
                {twoFaBusy ? "Disabling..." : "Disable 2FA"}
              </Button>
            </form>
          ) : setupQr ? (
            <div className="grid gap-6 border-t border-separator-border pt-4 md:grid-cols-2">
              <div className="flex flex-col items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={setupQr}
                  alt="Scan QR code with your authenticator application"
                  className="size-44 rounded-2xl border border-border-button-default bg-background-primary-default p-2"
                />
                <div className="text-caption-1-regular text-text-secondary">
                  Manual secret key:{" "}
                  <code className="rounded bg-background-secondary-default px-2 py-0.5 font-mono text-text-primary">
                    <bdi>{setupSecret}</bdi>
                  </code>
                </div>
              </div>

              <form onSubmit={handleVerifyEnable2FA} className="flex flex-col justify-center gap-4">
                <Input
                  label="6-Digit Verification Code"
                  placeholder="123456"
                  dir="ltr"
                  maxLength={6}
                  value={otpCode}
                  onChange={setOtpCode}
                  isRequired
                />
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    variant="primary"
                    leadingIcon={RiShieldCheckLine}
                    disabled={twoFaBusy || otpCode.length !== 6}
                  >
                    {twoFaBusy ? "Verifying..." : "Verify & Enable 2FA"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setSetupQr(null);
                      setSetupSecret(null);
                      setOtpCode("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </div>
          ) : (
            <div className="border-t border-separator-border pt-4">
              <Button
                variant="secondary"
                leadingIcon={RiQrCodeLine}
                onClick={() => void handleBegin2FA()}
                disabled={twoFaBusy}
              >
                {twoFaBusy ? "Generating QR..." : "Set Up Two-Factor Authentication"}
              </Button>
            </div>
          )}
        </section>
      </div>

      <AlertDialog
        isOpen={revokeDialogOpen}
        onOpenChange={setRevokeDialogOpen}
        title="Sign out from all devices?"
        description="This immediately invalidates every active session across all browsers and devices. You will need to sign in again."
        confirmLabel="Revoke all sessions"
        onConfirm={() => void handleLogoutAllDevices()}
      />
    </div>
  );
}
