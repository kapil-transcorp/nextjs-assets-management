import Link from "next/link";
import { RiToolsLine } from "@remixicon/react";
import { ButtonLink } from "@/components/base/buttons/button";
import { AppLogo } from "@/components/shared/app-logo";

export default function MaintenancePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background-full px-4 py-12">
      <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-3xl border border-border-button-default bg-background-primary-default p-8 text-center">
        <AppLogo />
        <div className="flex size-14 items-center justify-center rounded-2xl bg-status-orange-background text-status-orange-text">
          <RiToolsLine className="size-7" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="text-title-2-medium text-text-primary">
            Scheduled System Maintenance
          </h1>
          <p className="text-body-regular text-text-secondary">
            Asset Management is temporarily in maintenance mode while administrators perform system updates. Standard access will resume shortly.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <ButtonLink href="/login" variant="secondary" size="small">
            Return to Sign In
          </ButtonLink>
          <Link
            href="/api/health"
            className="text-caption-1-medium text-text-tertiary hover:text-text-primary"
          >
            Check system status
          </Link>
        </div>
      </div>
    </main>
  );
}
