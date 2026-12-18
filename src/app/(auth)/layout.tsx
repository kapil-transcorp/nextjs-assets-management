import type { ReactNode } from "react";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-background-full">
      <header className="flex items-center justify-end px-6 py-4">
        <ThemeSwitcher />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-12">
        {children}
      </main>
    </div>
  );
}
