"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useConvex, useMutation, useQuery } from "convex/react";
import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/bits";
import { DEMO_PASSWORD } from "@/convex/lib/reference";
import { errorText, localToday } from "@/lib/format";
import { CHALLENGE_KEY, useMe } from "@/lib/session";
import {
  ArrowRight,
  Eye,
  EyeOff,
  FlaskConical,
  LoaderCircle,
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const convex = useConvex();
  const { token, ready, save, me } = useMe();
  const signIn = useMutation(api.auth.signIn);
  const verify = useMutation(api.auth.verifyTotp);
  const seed = useMutation(api.seed.run);
  const authMode = useQuery(api.auth.mode, {});
  const [codeWindow, setCodeWindow] = useState(0);
  const demoCode = useQuery(api.auth.demoCode, {
    email: "demo@meerkat.health",
    refresh: codeWindow,
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(
      () => setCodeWindow(Math.floor(Date.now() / 30_000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (ready && token && me) router.replace("/home");
  }, [ready, token, me, router]);

  async function onPassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const step = await signIn({ email, password });
      if (step.step === "done") {
        save(step.token);
        router.push("/home");
        return;
      }
      if (step.step === "enroll") {
        sessionStorage.setItem(CHALLENGE_KEY, step.challenge);
        router.push("/enroll");
        return;
      }
      setChallenge(step.challenge);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function onCode(event: FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    setBusy(true);
    try {
      const session = await verify({ challenge, code });
      save(session.token);
      router.push("/home");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function enterDemo() {
    setBusy(true);
    try {
      await seed({ today: localToday() });
      const step = await signIn({
        email: "demo@meerkat.health",
        password: DEMO_PASSWORD,
      });
      if (step.step === "done") {
        save(step.token);
        router.push("/home");
        return;
      }
      if (step.step !== "login")
        throw new Error("The demo account still needs an authenticator.");
      const current = await convex.query(api.auth.demoCode, {
        email: "demo@meerkat.health",
        refresh: Date.now(),
      });
      if (!current)
        throw new Error(
          "Demo access is disabled. Sign in with your practice account.",
        );
      const session = await verify({
        challenge: step.challenge,
        code: current,
      });
      save(session.token);
      router.push("/home");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] leading-none font-extrabold tracking-[-0.045em]">
        {challenge ? "One more step" : "Sign in"}
      </h1>
      <p className="mt-3 text-base text-muted-foreground">
        {challenge
          ? "Enter the code from your authenticator app to securely sign in."
          : "Welcome to Meerkat Health."}
      </p>
      {challenge ? (
        <form onSubmit={onCode} className="mt-8 grid gap-4">
          <Field
            label="Authenticator code"
            hint="You can also use a backup code."
          >
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              placeholder="000 000"
              required
              autoFocus
              className="h-12 text-center text-xl tracking-[0.25em]"
            />
          </Field>
          <Button type="submit" disabled={busy} className="h-11">
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" />
                Checking…
              </>
            ) : (
              <>
                Verify & sign in
                <ArrowRight />
              </>
            )}
          </Button>
          <button
            type="button"
            className="text-sm text-primary"
            onClick={() => setChallenge(null)}
          >
            Use a different account
          </button>
        </form>
      ) : (
        <form onSubmit={onPassword} className="mt-8 grid gap-5">
          <Field label="Email">
            <Input
              type="email"
              autoComplete="username"
              placeholder="you@practice.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="h-11"
            />
          </Field>
          <Field label="Password">
            <span className="relative block">
              <Input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="h-11 pr-11"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((show) => !show)}
                className="absolute right-3 top-3.5 text-muted-foreground hover:text-primary"
              >
                {showPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </span>
          </Field>
          <Button type="submit" disabled={busy} className="mt-2 w-full">
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" />
                Checking…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
          <Link
            href="/signup"
            className="mt-3 justify-self-start text-base font-medium text-[#2866b5] underline decoration-[1.5px] underline-offset-4 hover:text-[#102d54]"
          >
            Create an account
          </Link>
        </form>
      )}
      {authMode?.demo ? (
        <>
      <div className="mt-8 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        Just exploring?
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="mt-5 rounded-xl border border-[#e2d9c6] bg-white/70 p-4">
        <div className="flex items-center gap-2">
          <FlaskConical className="size-4 text-[#2866b5]" />
          <p className="text-xs font-bold">Take a look around</p>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Explore a fictional Windhoek practice with sample patients, visits,
          and claims.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-3 h-9 w-full text-xs"
          disabled={busy}
          onClick={() => void enterDemo()}
        >
          Open demo practice
          <ArrowRight className="ml-auto" />
        </Button>
        <details className="mt-3 text-xs leading-5 text-muted-foreground">
          <summary>Manual demo sign-in details</summary>
          <p className="mt-2 break-all">
            demo@, doctor@, admin@ or platform@meerkat.health · {DEMO_PASSWORD}
            {authMode?.authenticator && demoCode ? ` · code ${demoCode}` : ""}
          </p>
        </details>
      </div>
        </>
      ) : null}
    </AuthFrame>
  );
}
