import { cx } from "@/utils/cx";

export interface AppLogoProps {
  name?: string;
  logoUrl?: string | null;
  compact?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: "size-7 rounded-lg",
  md: "size-8 rounded-2lg",
  lg: "size-10 rounded-xl",
} as const;

export function AppLogo({
  name = "Asset Management",
  logoUrl,
  compact = false,
  size = "md",
  className,
}: AppLogoProps) {
  return (
    <div className={cx("flex min-w-0 items-center gap-2.5", className)}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt={name}
          className={cx("shrink-0 object-cover border border-border-button-default", SIZE_MAP[size])}
        />
      ) : (
        <span
          aria-hidden="true"
          className={cx(
            "flex shrink-0 items-center justify-center bg-accent-600 text-text-white shadow-xs",
            SIZE_MAP[size],
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="size-4.5"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z" />
            <path d="M9 13h6" />
            <path d="M12 10v6" />
          </svg>
        </span>
      )}
      {!compact && (
        <span className="truncate text-headline-semibold text-text-primary">{name}</span>
      )}
    </div>
  );
}
