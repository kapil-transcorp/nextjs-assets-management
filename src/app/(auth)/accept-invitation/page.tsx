"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RiEyeLine, RiEyeOffLine, RiLockPasswordLine, RiUserLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Chip } from "@/components/base/badges/chip";
import { Input } from "@/components/base/input/input";
import { LinkButton } from "@/components/base/buttons/link-button";
import { Spinner } from "@/components/base/spinner/spinner";
import { AppLogo } from "@/components/shared/app-logo";
import { toast } from "@/components/base/toast/toast";

interface InvitationInfo {
  email: string;
  name: string | null;
  roleName: string;
  departmentName: string | null;
}

function AcceptInvitationInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") || "";

  const [loading, setLoading] = useState(Boolean(token));
  const [invite, setInvite] = useState<InvitationInfo | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(
    token ? null : "Invitation token is missing.",
  );

  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/auth/accept-invitation?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Invalid invitation.");
        setInvite(data);
        if (data.name) setName(data.name);
      })
      .catch((err: Error) => {
        setInviteError(err.message);
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirmPassword) {
      setSubmitError("Passwords do not match.");
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/auth/accept-invitation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Failed to activate account.");
        return;
      }
      toast.success("Account activated", {
        description: "You can now sign in with your new password.",
      });
      router.push("/login");
    } catch {
      setSubmitError("Network error while activating account.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex w-full max-w-[420px] flex-col rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs sm:p-8">
      <div className="mb-5">
        <AppLogo />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Spinner size="md" />
        </div>
      ) : inviteError || !invite ? (
        <div className="flex flex-col gap-4">
          <h1 className="text-title-2-medium text-text-primary">Invitation unavailable</h1>
          <p className="text-body-regular text-text-secondary">
            {inviteError || "This invitation link is no longer valid."}
          </p>
          <LinkButton href="/login">Go to sign in</LinkButton>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="text-title-2-medium text-text-primary">Accept invitation</h1>
            <p className="text-body-regular text-text-secondary">
              Complete your account setup for <span className="text-body-medium text-text-primary">{invite.email}</span>.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Chip variant="caption" color="blue">{invite.roleName}</Chip>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <Input
              label="Full name"
              value={name}
              onChange={setName}
              leadingIcon={RiUserLine}
              placeholder="Your full name"
              isRequired
            />
            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={setPassword}
              leadingIcon={RiLockPasswordLine}
              hint="Minimum 10 characters with upper, lower, number, and symbol."
              trailingAddon={
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="flex size-6 cursor-pointer items-center justify-center rounded-md text-foreground-icon-tertiary hover:text-foreground-icon-primary"
                >
                  {showPassword ? <RiEyeOffLine className="size-4" aria-hidden /> : <RiEyeLine className="size-4" aria-hidden />}
                </button>
              }
              isRequired
            />
            <Input
              label="Confirm password"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={setConfirmPassword}
              leadingIcon={RiLockPasswordLine}
              isRequired
            />
            {submitError && (
              <p role="alert" className="text-body-2-medium text-text-error-primary">
                {submitError}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting ? "Activating..." : "Activate account"}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense fallback={<Spinner size="md" />}>
      <AcceptInvitationInner />
    </Suspense>
  );
}
