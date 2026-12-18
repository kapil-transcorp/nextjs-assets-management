"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { RiEyeLine, RiEyeOffLine, RiShieldKeyholeLine } from "@remixicon/react";
import { AuthCard } from "@/components/application/auth/auth-card";
import { AppLogo } from "@/components/shared/app-logo";
import { toast } from "@/components/base/toast/toast";

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "Invalid email address or password.",
  ACCOUNT_DISABLED: "This account has been deactivated. Contact your administrator.",
  ACCOUNT_LOCKED: "Account temporarily locked due to repeated failed attempts. Try again later.",
  RATE_LIMITED: "Too many sign-in attempts. Please wait a few minutes and try again.",
  INVALID_TWO_FACTOR: "The 6-digit authenticator code was incorrect.",
  INVALID_INPUT: "Please enter a valid email address and password.",
};

export function LoginForm({ appName = "Asset Management" }: { appName?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const nextUrl =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : "/dashboard";

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [twoFactorStep, setTwoFactorStep] = useState<{
    email: string;
    password: string;
    rememberMe: boolean;
  } | null>(null);
  const [totpCode, setTotpCode] = useState("");

  async function attemptSignIn(payload: {
    email: string;
    password: string;
    rememberMe: boolean;
    totpCode?: string;
  }) {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await signIn("credentials", {
        email: payload.email,
        password: payload.password,
        rememberMe: String(payload.rememberMe),
        totpCode: payload.totpCode ?? "",
        redirect: false,
      });

      if (result?.error) {
        const code = result.code || result.error;
        if (code === "TWO_FACTOR_REQUIRED") {
          setTwoFactorStep({
            email: payload.email,
            password: payload.password,
            rememberMe: payload.rememberMe,
          });
          setTotpCode("");
          return;
        }
        setErrorMessage(
          ERROR_MESSAGES[code] || "Unable to sign in. Please verify your credentials.",
        );
        return;
      }

      toast.success("Signed in", {
        description: `Welcome back to ${appName}.`,
      });
      router.push(nextUrl);
      router.refresh();
    } catch {
      setErrorMessage("A network error occurred while signing in.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (twoFactorStep) {
    return (
      <AuthCard
        mode="verify"
        logo={
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent-500/15 text-accent-500">
            <RiShieldKeyholeLine className="size-5" aria-hidden />
          </span>
        }
        title="Two-factor verification"
        description={`Enter the 6-digit code from your authenticator app for ${twoFactorStep.email}.`}
        code={totpCode}
        onCodeChange={setTotpCode}
        codeInvalid={Boolean(errorMessage)}
        isSubmitting={isSubmitting}
        onComplete={(code) => {
          void attemptSignIn({ ...twoFactorStep, totpCode: code });
        }}
        onSubmit={() => {
          void attemptSignIn({ ...twoFactorStep, totpCode });
        }}
        onResend={() => {
          setTwoFactorStep(null);
          setTotpCode("");
          setErrorMessage(null);
        }}
        status={
          errorMessage ? (
            <p role="alert" className="text-body-2-medium text-text-error-primary">
              {errorMessage}
            </p>
          ) : null
        }
        footnote="Lost access to your authenticator? Contact your Super Admin to reset 2FA."
      />
    );
  }

  return (
    <AuthCard
      mode="signin"
      providers={[]}
      hideSwitchFooter
      isSubmitting={isSubmitting}
      logo={<AppLogo name={appName} />}
      title="Sign in to your workspace"
      description="Enter your corporate credentials to access authorized digital assets."
      rememberName="rememberMe"
      forgotHref="/forgot-password"
      passwordProps={{
        type: showPassword ? "text" : "password",
        trailingAddon: (
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((prev) => !prev)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-md text-foreground-icon-tertiary transition-colors hover:text-foreground-icon-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
          >
            {showPassword ? (
              <RiEyeOffLine className="size-4" aria-hidden />
            ) : (
              <RiEyeLine className="size-4" aria-hidden />
            )}
          </button>
        ),
      }}
      onSubmit={(formData) => {
        const email = String(formData.get("email") || "").trim();
        const password = String(formData.get("password") || "");
        const rememberMe = formData.get("rememberMe") === "on";
        void attemptSignIn({ email, password, rememberMe });
      }}
      status={
        errorMessage ? (
          <p role="alert" className="text-body-2-medium text-text-error-primary">
            {errorMessage}
          </p>
        ) : null
      }
      footnote="Internal workspace platform. Access is restricted to invited members."
    />
  );
}
