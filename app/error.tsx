"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <main className="mx-auto grid min-h-svh max-w-lg place-items-center px-6">
      <div className="w-full rounded-xl border border-border bg-white p-8 text-center shadow-sm">
        <span className="mx-auto mb-5 flex size-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <TriangleAlert className="size-6" />
        </span>
        <h1 className="text-xl font-bold">Something went wrong</h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">
          We couldn’t load this part of your workspace. Try again in a moment.
        </p>
        <Button className="mt-6" onClick={reset}>
          <RefreshCw />
          Try again
        </Button>
      </div>
    </main>
  );
}
