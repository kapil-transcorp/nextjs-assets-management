import { RiTimeLine } from "@remixicon/react";
import { ButtonLink } from "@/components/base/buttons/button";
import { AppLogo } from "@/components/shared/app-logo";

export default function SessionExpiredPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background-full p-6">
      <div className="flex w-full max-w-[440px] flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-xs">
        <AppLogo />
        <span className="flex size-11 items-center justify-center rounded-xl bg-status-yellow-background text-status-yellow-text">
          <RiTimeLine className="size-5" aria-hidden />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-title-1-medium text-text-primary">Session expired</h1>
          <p className="text-body-regular text-text-secondary">
            Your session has timed out or was revoked for security reasons. Please sign in again to continue working.
          </p>
        </div>
        <div className="pt-1">
          <ButtonLink href="/login" className="w-full">
            Sign in again
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
