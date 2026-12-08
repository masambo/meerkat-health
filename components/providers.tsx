"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ReactNode } from "react";
import { SessionProvider } from "@/lib/session";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = url ? new ConvexReactClient(url) : null;

export function Providers({ children }: { children: ReactNode }) {
  if (!convex) {
    return (
      <main className="mx-auto grid min-h-svh max-w-lg place-items-center px-6">
        <div className="rounded-xl bg-white p-8 shadow-sm ring-1 ring-primary/20">
          <p className="text-sm font-bold text-primary">Meerkat Health</p>
          <h1 className="mt-2 text-2xl font-bold">Connect the backend</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Start Convex once so the app has a database. In this folder, run{" "}
            <code className="rounded bg-primary/8 px-1.5 py-0.5">
              npx convex dev
            </code>
            , then{" "}
            <code className="rounded bg-primary/8 px-1.5 py-0.5">
              npm run dev
            </code>
            .
          </p>
        </div>
      </main>
    );
  }
  return (
    <ConvexProvider client={convex}>
      <SessionProvider>{children}</SessionProvider>
    </ConvexProvider>
  );
}
