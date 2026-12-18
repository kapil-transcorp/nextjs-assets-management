"use client";

import { useState, type FormEvent } from "react";
import { RiArrowLeftLine, RiMailCheckLine, RiMailLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { LinkButton } from "@/components/base/buttons/link-button";
import { Input } from "@/components/base/input/input";
import { AppLogo } from "@/components/shared/app-logo";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to process your request.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Network error while sending reset link.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex w-full max-w-[400px] flex-col rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs sm:p-8">
      <div className="mb-5">
        <AppLogo />
      </div>

      {submitted ? (
        <div className="flex flex-col gap-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-status-lime-background text-status-lime-text">
            <RiMailCheckLine className="size-5" aria-hidden />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-title-2-medium text-text-primary">Check your email</h1>
            <p className="text-body-regular text-text-secondary">
              If an active account exists for <span className="text-body-medium text-text-primary">{email}</span>, a password reset link has been sent.
            </p>
          </div>
          <LinkButton href="/login" leadingIcon={RiArrowLeftLine}>
            Back to sign in
          </LinkButton>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-title-2-medium text-text-primary">Forgot password</h1>
            <p className="text-body-regular text-text-secondary">
              Enter your corporate email address and we will send you a password reset link.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="you@company.com"
              leadingIcon={RiMailLine}
              isRequired
            />
            {error && (
              <p role="alert" className="text-body-2-medium text-text-error-primary">
                {error}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting ? "Sending..." : "Send reset link"}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <LinkButton href="/login" leadingIcon={RiArrowLeftLine}>
              Back to sign in
            </LinkButton>
          </div>
        </>
      )}
    </div>
  );
}
