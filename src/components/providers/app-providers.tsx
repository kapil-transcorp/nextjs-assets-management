"use client";

import type { ReactNode } from "react";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { Toaster } from "@/components/base/toast/toast";
import { StoreProvider } from "@/components/providers/store-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";

export function AppProviders({
  children,
  locale = "en-US",
}: {
  children: ReactNode;
  locale?: string;
}) {
  return (
    <StoreProvider>
      <DirectionProvider locale={locale}>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </DirectionProvider>
    </StoreProvider>
  );
}
