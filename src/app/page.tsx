import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionAuth } from "@/lib/auth/session";
import { Spinner } from "@/components/base/spinner/spinner";

async function EntryRedirect() {
  const { status } = await getSessionAuth();
  if (status === "authenticated") {
    redirect("/dashboard");
  }
  redirect("/login");
  return null;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background-full">
          <Spinner size="md" />
        </div>
      }
    >
      <EntryRedirect />
    </Suspense>
  );
}
