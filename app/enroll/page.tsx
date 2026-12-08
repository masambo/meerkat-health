"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { FormEvent, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { AuthFrame } from "@/components/auth-frame";
import { Field } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/format";
import { CHALLENGE_KEY, useSession } from "@/lib/session";

export default function EnrollPage() {
  const router = useRouter();
  const { save } = useSession();
  const begin = useMutation(api.auth.beginEnroll);
  const confirm = useMutation(api.auth.confirmEnroll);
  const [setup, setSetup] = useState<{
    secret: string;
    otpauthUrl: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const challenge = sessionStorage.getItem(CHALLENGE_KEY);
    if (!challenge) return;
    void begin({ challenge })
      .then(setSetup)
      .catch((error) => toast.error(errorText(error)));
  }, [begin]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const challenge = sessionStorage.getItem(CHALLENGE_KEY);
    if (!challenge) return;
    setBusy(true);
    try {
      const result = await confirm({ challenge, code });
      sessionStorage.removeItem(CHALLENGE_KEY);
      save(result.token);
      setBackup(result.backupCodes);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <p className="text-sm font-bold text-primary">Two-factor sign-in</p>
      <h1 className="mt-2 text-[clamp(2rem,3.4vw,3rem)] leading-none font-extrabold tracking-[-0.045em]">Add an authenticator</h1>
      {backup ? (
        <div className="mt-6">
          <p className="text-sm leading-6 text-muted-foreground">
            Save these backup codes somewhere private. Each code works once if
            you lose the authenticator.
          </p>
          <ul className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-white p-4 font-mono text-sm ring-1 ring-primary/20">
            {backup.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <Button className="mt-4 h-10" onClick={() => router.push("/home")}>
            Continue to the practice
          </Button>
        </div>
      ) : setup ? (
        <form onSubmit={onSubmit} className="mt-6 grid gap-4">
          <div className="flex flex-col items-start gap-4 rounded-xl bg-white p-4 ring-1 ring-primary/20 sm:flex-row">
            <QRCodeSVG value={setup.otpauthUrl} size={148} />
            <div>
              <p className="text-sm leading-6 text-muted-foreground">
                Scan this with an authenticator app, or enter the key manually.
              </p>
              <p className="mt-2 font-mono text-xs break-all">{setup.secret}</p>
            </div>
          </div>
          <Field label="6-digit code">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              inputMode="numeric"
              required
              className="h-10"
            />
          </Field>
          <Button type="submit" disabled={busy} className="h-10">
            {busy ? "Confirming…" : "Confirm and sign in"}
          </Button>
        </form>
      ) : (
        <p className="mt-6 text-sm leading-6 text-muted-foreground">
          This setup step has expired.{" "}
          <Link href="/" className="font-bold text-primary">
            Sign in again
          </Link>
          .
        </p>
      )}
    </AuthFrame>
  );
}
