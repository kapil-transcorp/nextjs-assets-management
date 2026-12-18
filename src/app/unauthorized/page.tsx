import { RiShieldLine } from "@remixicon/react";
import { ButtonLink } from "@/components/base/buttons/button";
import { AppLogo } from "@/components/shared/app-logo";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background-full p-6">
      <div className="flex w-full max-w-[440px] flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-xs">
        <AppLogo />
        <span className="flex size-11 items-center justify-center rounded-xl bg-status-rose-background text-status-rose-text">
          <RiShieldLine className="size-5" aria-hidden />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-title-1-medium text-text-primary">Access denied</h1>
          <p className="text-body-regular text-text-secondary">
            You do not have sufficient permissions to view this resource or perform this action. Contact your administrator or Super Admin if you need access.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <ButtonLink href="/dashboard">Return to dashboard</ButtonLink>
          <ButtonLink variant="secondary" href="/login">
            Switch account
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
