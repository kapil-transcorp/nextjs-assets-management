"use client";

import { useState, type MouseEvent } from "react";
import { RiCheckLine, RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react";
import {
  Dropdown,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@/components/base/dropdown/dropdown";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import {
  useAppTheme,
  type ThemePreference,
} from "@/components/providers/theme-provider";
import { cx } from "@/utils/cx";

const THEME_OPTIONS: {
  id: ThemePreference;
  label: string;
  Icon: typeof RiSunLine;
}[] = [
  { id: "light", label: "Light", Icon: RiSunLine },
  { id: "dark", label: "Dark", Icon: RiMoonLine },
  { id: "system", label: "System", Icon: RiComputerLine },
];

export function ThemeSwitcher({ className }: { className?: string }) {
  const { preference, resolvedTheme, setPreference } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);

  const TriggerIcon =
    preference === "system"
      ? RiComputerLine
      : resolvedTheme === "dark"
        ? RiMoonLine
        : RiSunLine;

  const handleSelect = (
    next: ThemePreference,
    event?: MouseEvent<HTMLElement>,
  ) => {
    const origin =
      event && (event.clientX !== 0 || event.clientY !== 0)
        ? { x: event.clientX, y: event.clientY }
        : null;
    setPreference(next, { origin, element: event?.currentTarget ?? null });
    setIsOpen(false);
  };

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      <DropdownTrigger
        aria-label={`Theme: ${preference}`}
        className={cx(
          "flex size-9 shrink-0 items-center justify-center rounded-2lg border border-border-button-default bg-background-primary-default text-foreground-icon-secondary transition-colors duration-150 hover:border-border-button-hover hover:bg-background-primary-hover hover:text-foreground-icon-primary active:bg-background-primary-active",
          className,
        )}
      >
        <TriggerIcon className="size-4.5" aria-hidden />
      </DropdownTrigger>
      <DropdownPopover
        aria-label="Select theme"
        placement="bottom end"
        variant="compact"
        className="w-40"
      >
        {THEME_OPTIONS.map(({ id, label, Icon }) => {
          const active = preference === id;
          return (
            <DropdownItem
              key={id}
              selected={active}
              onSelect={() => handleSelect(id)}
              className="justify-between"
            >
              <span className="flex items-center gap-2">
                <Icon
                  className={cx(
                    "size-4 shrink-0",
                    active
                      ? "text-foreground-icon-primary"
                      : "text-foreground-icon-secondary",
                  )}
                  aria-hidden
                />
                <span>{label}</span>
              </span>
              {active && (
                <RiCheckLine
                  className="size-4 shrink-0 text-accent-500"
                  aria-hidden
                />
              )}
            </DropdownItem>
          );
        })}
      </DropdownPopover>
    </Dropdown>
  );
}

export function ThemeSegmentedControl({ className }: { className?: string }) {
  const { preference, setPreference } = useAppTheme();

  return (
    <SegmentedControl
      aria-label="Theme preference"
      selectedKeys={[preference]}
      onSelectionChange={(keys) => {
        const next = [...(keys as Set<string>)][0] as ThemePreference | undefined;
        if (next) setPreference(next);
      }}
      className={className}
    >
      {THEME_OPTIONS.map(({ id, label, Icon }) => (
        <SegmentedControlItem key={id} id={id}>
          <span className="flex items-center gap-1.5">
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{label}</span>
          </span>
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
