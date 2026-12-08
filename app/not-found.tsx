import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center px-6">
      <div className="max-w-md text-center">
        <span className="mx-auto mb-6 flex size-16 items-center justify-center rounded-xl border border-border bg-white text-primary">
          <Compass className="size-7" />
        </span>
        <p className="text-xs font-bold tracking-widest text-primary">
          404 · PAGE NOT FOUND
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">
          Let’s find your way back.
        </h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">
          This page may have moved, or the link may be incomplete. Your practice
          overview is a good place to start.
        </p>
        <Button asChild className="mt-6">
          <Link href="/home">
            <ArrowLeft />
            Back to overview
          </Link>
        </Button>
      </div>
    </main>
  );
}
