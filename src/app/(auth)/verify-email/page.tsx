"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RiErrorWarningLine, RiMailCheckLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Spinner } from "@/components/base/spinner/spinner";
import { AppLogo } from "@/components/shared/app-logo";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error",
  );
  const [message, setMessage] = useState(
    token ? "Verifying your email address..." : "Verification token is missing.",
  );

  useEffect(() => {
    if (!token) return;
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Verification failed.");
        setStatus("success");
        setMessage(data.message || "Your email address has been verified.");
      })
      .catch((err: Error) => {
        setStatus("error");
        setMessage(err.message);
      });
  }, [token]);

  return (
    <div className="flex w-full max-w-[400px] flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs sm:p-8">
      <AppLogo />
      {status === "loading" ? (
        <div className="flex items-center gap-3 py-4">
          <Spinner size="sm" />
          <p className="text-body-regular text-text-secondary">{message}</p>
        </div>
      ) : (
        <>
          <span
            className={
              status === "success"
                ? "flex size-10 items-center justify-center rounded-xl bg-status-lime-background text-status-lime-text"
                : "flex size-10 items-center justify-center rounded-xl bg-status-rose-background text-status-rose-text"
            }
          >
            {status === "success" ? (
              <RiMailCheckLine className="size-5" aria-hidden />
            ) : (
              <RiErrorWarningLine className="size-5" aria-hidden />
            )}
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-title-2-medium text-text-primary">
              {status === "success" ? "Email verified" : "Verification failed"}
            </h1>
            <p className="text-body-regular text-text-secondary">{message}</p>
          </div>
          <Button onClick={() => router.push("/login")} className="w-full">
            Continue to sign in
          </Button>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<Spinner size="md" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
