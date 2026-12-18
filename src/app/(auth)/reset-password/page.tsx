"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { RiCheckLine, RiEyeLine, RiEyeOffLine, RiLockPasswordLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { LinkButton } from "@/components/base/buttons/link-button";
import { Input } from "@/components/base/input/input";
import { Spinner } from "@/components/base/spinner/spinner";
import { AppLogo } from "@/components/shared/app-logo";
import { toast } from "@/components/base/toast/toast";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("Reset token is missing from the link.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to reset password.");
        return;
      }
      setDone(true);
      toast.success("Password updated", {
        description: "All previous sessions have been signed out.",
      });
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex w-full max-w-[400px] flex-col rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs sm:p-8">
      <div className="mb-5">
        <AppLogo />
      </div>

      {done ? (
        <div className="flex flex-col gap-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-status-lime-background text-status-lime-text">
            <RiCheckLine className="size-5" aria-hidden />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-title-2-medium text-text-primary">Password updated</h1>
            <p className="text-body-regular text-text-secondary">
              Your password has been reset. You can now sign in with your new credentials.
            </p>
          </div>
          <Button onClick={() => router.push("/login")} className="w-full">
            Continue to sign in
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-title-2-medium text-text-primary">Reset password</h1>
            <p className="text-body-regular text-text-secondary">
              Choose a strong password with at least 10 characters, uppercase, lowercase, a digit, and a symbol.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <Input
              label="New password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={setPassword}
              leadingIcon={RiLockPasswordLine}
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
              label="Confirm new password"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={setConfirmPassword}
              leadingIcon={RiLockPasswordLine}
              isRequired
            />
            {error && (
              <p role="alert" className="text-body-2-medium text-text-error-primary">
                {error}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting || !token} className="w-full">
              {isSubmitting ? "Updating..." : "Update password"}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <LinkButton href="/login">Back to sign in</LinkButton>
          </div>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Spinner size="md" />}>
      <ResetPasswordInner />
    </Suspense>
  );
}
