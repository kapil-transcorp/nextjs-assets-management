"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  applyTheme,
  applyThemeWithTransition,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from "@/components/application/theme/theme-toggle";
import { restoreAccent } from "@/components/application/theme/accent";

export type ThemePreference = "light" | "dark" | "system";

export const THEME_PREFERENCE_STORAGE_KEY = "asset-dam:theme-preference";
const THEME_PREFERENCE_EVENT = "asset-dam:theme-preference-change";

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ThemeMode;
  setPreference: (
    next: ThemePreference,
    options?: { origin?: { x: number; y: number } | null; element?: HTMLElement | null },
  ) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredPreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const val = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    if (val === "light" || val === "dark" || val === "system") return val;
    const legacy = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (legacy === "light" || legacy === "dark") return legacy;
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }
  return "system";
}

function resolveTheme(pref: ThemePreference): ThemeMode {
  return pref === "system" ? getSystemTheme() : pref;
}

function subscribePreference(listener: () => void) {
  const onChange = () => listener();
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_PREFERENCE_STORAGE_KEY || e.key === THEME_STORAGE_KEY) {
      listener();
    }
  };
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  mql.addEventListener("change", onChange);
  window.addEventListener(THEME_PREFERENCE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    mql.removeEventListener("change", onChange);
    window.removeEventListener(THEME_PREFERENCE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = useSyncExternalStore(
    subscribePreference,
    readStoredPreference,
    () => "system" as ThemePreference,
  );

  const resolvedTheme = useSyncExternalStore(
    subscribePreference,
    () => resolveTheme(readStoredPreference()),
    () => "light" as ThemeMode,
  );

  useEffect(() => {
    restoreAccent();
  }, []);

  useEffect(() => {
    const resolved = resolveTheme(preference);
    applyTheme(resolved, { persist: true });
  }, [preference]);

  useEffect(() => {
    if (preference !== "system") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = () => {
      applyTheme(mql.matches ? "dark" : "light", { persist: true });
      window.dispatchEvent(new CustomEvent(THEME_PREFERENCE_EVENT));
    };
    mql.addEventListener("change", handleSystemChange);
    return () => mql.removeEventListener("change", handleSystemChange);
  }, [preference]);

  const setPreference = useCallback(
    (
      next: ThemePreference,
      options?: { origin?: { x: number; y: number } | null; element?: HTMLElement | null },
    ) => {
      try {
        window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, next);
      } catch {
        // Ignore storage failure.
      }
      const nextResolved = resolveTheme(next);
      window.dispatchEvent(new CustomEvent(THEME_PREFERENCE_EVENT));
      void applyThemeWithTransition(nextResolved, {
        origin: options?.origin ?? null,
        element: options?.element ?? null,
      });
    },
    [],
  );

  return (
    <ThemeContext.Provider value={{ preference, resolvedTheme, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useAppTheme must be used within ThemeProvider");
  }
  return ctx;
}
