"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { FormEvent, useEffect, useState } from "react";
import { ImageUp, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { AuthFrame } from "@/components/auth-frame";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WORKPLACE_OPTIONS, workplaceKind } from "@/convex/lib/reference";
import { errorText } from "@/lib/format";
import { CHALLENGE_KEY, useSession } from "@/lib/session";
import { Brand, DEFAULT_BRAND } from "@/convex/lib/brand";
import { applyBrand } from "@/components/brand-theme";
import { PaletteGrid, uploadLogo } from "@/components/branding/look";

export default function SignupPage() {
  const router = useRouter();
  const signUp = useMutation(api.auth.signUp);
  const logoUploadUrl = useMutation(api.branding.logoUploadUrl);
  const saveLogo = useMutation(api.branding.saveLogo);
  const [brand, setBrand] = useState<Brand>(DEFAULT_BRAND);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  useEffect(() => {
    applyBrand(brand, false);
  }, [brand]);
  useEffect(() => () => applyBrand(null, false), []);
  const { save } = useSession();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    kind: "",
    discipline: "",
    practiceName: "",
    practiceNumber: "",
    city: "",
    name: "",
    email: "",
    password: "",
    confirm: "",
  });

  function set(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (form.password !== form.confirm) {
      toast.error("The passwords do not match.");
      return;
    }
    if (!form.kind) {
      toast.error("Choose the type of practice.");
      return;
    }
    setBusy(true);
    try {
      const result = await signUp({
        kind: workplaceKind(form.kind),
        discipline: form.kind === "other" ? form.discipline : undefined,
        brand,
        practiceName: form.practiceName,
        practiceNumber: form.practiceNumber,
        city: form.city,
        name: form.name,
        email: form.email,
        password: form.password,
      });
      if (result.step === "done") {
        save(result.token);
        applyBrand(brand);
        if (logo) {
          try {
            const storageId = await uploadLogo(() => logoUploadUrl({ token: result.token }), logo);
            await saveLogo({ token: result.token, storageId });
          } catch (error) {
            toast.error(`The practice was created, but the logo did not upload: ${errorText(error)} Add it under Practice → Look and feel.`);
          }
        }
        router.push("/home");
        return;
      }
      sessionStorage.setItem(CHALLENGE_KEY, result.challenge);
      router.push("/enroll");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <p className="text-sm font-bold text-primary">New practice</p>
      <h1 className="mt-2 text-[clamp(2rem,3.4vw,3rem)] leading-none font-extrabold tracking-[-0.045em]">Create your practice account</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        You will be the practice admin and can add your team afterwards.
      </p>
      <form onSubmit={onSubmit} className="mt-8 grid gap-4">
        <Field
          label="Type of practice"
          hint="This is fixed once registered. A practice with more than one discipline registers each one as its own practice."
        >
          <select
            className={selectClass}
            value={form.kind}
            onChange={(event) => set("kind", event.target.value)}
            required
          >
            <option value="" disabled>
              Choose the type of practice
            </option>
            {WORKPLACE_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {form.kind === "other" ? (
          <Field label="Discipline" hint="For example chiropractic, dietetics, psychology or occupational therapy.">
            <Input
              value={form.discipline}
              onChange={(event) => set("discipline", event.target.value)}
              required
              minLength={3}
              className="h-10"
            />
          </Field>
        ) : null}
        <Field label="Practice name">
          <Input
            value={form.practiceName}
            onChange={(event) => set("practiceName", event.target.value)}
            required
            className="h-10"
          />
        </Field>
        <Field label="Namaf practice number" hint="13 digits.">
          <Input
            value={form.practiceNumber}
            onChange={(event) => set("practiceNumber", event.target.value)}
            required
            className="h-10"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City">
            <Input
              value={form.city}
              onChange={(event) => set("city", event.target.value)}
              required
              className="h-10"
            />
          </Field>
          <Field label="Your name">
            <Input
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              required
              className="h-10"
            />
          </Field>
        </div>
        <Field label="Email">
          <Input
            type="email"
            value={form.email}
            onChange={(event) => set("email", event.target.value)}
            required
            className="h-10"
          />
        </Field>
        <Field
          label="Password"
          hint="At least 10 characters, including a number."
        >
          <Input
            type="password"
            value={form.password}
            onChange={(event) => set("password", event.target.value)}
            required
            className="h-10"
          />
        </Field>
        <Field label="Confirm password">
          <Input
            type="password"
            value={form.confirm}
            onChange={(event) => set("confirm", event.target.value)}
            required
            className="h-10"
          />
        </Field>
        <fieldset className="grid gap-4 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-bold">Make it yours</legend>
          <p className="-mt-1 text-[13px] text-muted-foreground">Optional. You can change both later under Practice → Look and feel.</p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-14 w-40 items-center justify-center rounded-md border border-dashed bg-white p-1.5">
              {logoPreview && logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
                <img src={logoPreview} alt="Your logo" className="max-h-11 max-w-full object-contain" />
              ) : (
                <span className="text-xs text-muted-foreground">Your logo</span>
              )}
            </div>
            <Button type="button" variant="outline" size="sm" asChild>
              <label className="cursor-pointer">
                <ImageUp /> {logo ? "Change" : "Choose a logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = "";
                    if (file && file.size > 1024 * 1024) return toast.error("The logo must be smaller than 1 MB.");
                    setLogo(file);
                    setLogoPreview(file ? URL.createObjectURL(file) : null);
                  }}
                />
              </label>
            </Button>
            {logo ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => {
                  setLogo(null);
                  setLogoPreview(null);
                }}>
                <X /> Remove
              </Button>
            ) : null}
          </div>
          <div>
            <p className="mb-2 text-[13px]">Colours</p>
            <PaletteGrid value={brand} onPick={setBrand} />
          </div>
        </fieldset>
        <Button type="submit" disabled={busy} className="h-10">
          {busy ? "Creating…" : "Create the practice"}
        </Button>
      </form>
      <p className="mt-6 text-sm">
        Already registered?{" "}
        <Link href="/" className="font-bold text-primary">
          Sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
