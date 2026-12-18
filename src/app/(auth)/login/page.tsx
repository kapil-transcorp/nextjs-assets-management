import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getSessionAuth } from "@/lib/auth/session";
import { LoginForm } from "@/features/auth/login-form";
import { Skeleton } from "@/components/base/skeleton/skeleton";

export const metadata: Metadata = {
  title: "Sign In",
};

async function LoginGate() {
  await connection();
  const { status } = await getSessionAuth();
  if (status === "authenticated") {
    redirect("/dashboard");
  }
  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-[400px] rounded-3xl border border-border-button-default bg-background-primary-default p-8">
          <Skeleton className="mb-4 h-8 w-40" />
          <Skeleton className="mb-6 h-4 w-64" />
          <Skeleton className="mb-4 h-10 w-full" />
          <Skeleton className="mb-4 h-10 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      }
    >
      <LoginGate />
    </Suspense>
  );
}
