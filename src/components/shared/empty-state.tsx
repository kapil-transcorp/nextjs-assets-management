import type { ComponentType, ReactNode } from "react";
import { RiFolderOpenLine } from "@remixicon/react";
import { cx } from "@/utils/cx";

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export interface EmptyStateProps {
  icon?: IconComponent;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon = RiFolderOpenLine,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center gap-4 rounded-3xl border border-border-button-default bg-background-primary-default px-6 py-14 text-center",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-background-secondary-default text-foreground-icon-secondary">
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <h2 className="text-headline-medium text-text-primary">{title}</h2>
        <p className="text-body-regular text-text-secondary">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
