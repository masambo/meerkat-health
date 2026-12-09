"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { Check, ImageUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Brand, brandProblem, Corners, isHex, PALETTES, readableOn, SidebarStyle } from "@/convex/lib/brand";
import { applyBrand } from "@/components/brand-theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/format";

/** Uploads a logo file and returns its storage id. */
export async function uploadLogo(getUrl: () => Promise<string>, file: File) {
  if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type)) throw new Error("Use a PNG, JPG, WebP or SVG image.");
  if (file.size > 1024 * 1024) throw new Error("The logo must be smaller than 1 MB.");
  const response = await fetch(await getUrl(), { method: "POST", headers: { "Content-Type": file.type }, body: file });
  if (!response.ok) throw new Error("The upload failed. Try again.");
  const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
  return storageId;
}

export function PaletteGrid({ value, onPick }: { value: Brand; onPick: (brand: Brand) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {PALETTES.map((palette) => {
        const active = value.palette === palette.id;
        return (
          <button
            key={palette.id}
            type="button"
            onClick={() => onPick({ ...value, palette: palette.id, primary: palette.primary, sidebar: palette.sidebar })}
            className={`group overflow-hidden rounded-lg border text-left transition-shadow hover:shadow-md ${active ? "border-foreground ring-2 ring-foreground/15" : "border-border"}`}
            aria-pressed={active}
          >
            <span className="flex h-14">
              <span className="w-1/3" style={{ background: palette.sidebar }} />
              <span className="flex flex-1 flex-col justify-center gap-1.5 bg-white px-2">
                <span className="h-2 w-3/4 rounded-full" style={{ background: palette.primary }} />
                <span className="h-1.5 w-1/2 rounded-full bg-muted" />
                <span className="h-1.5 w-2/3 rounded-full bg-muted" />
              </span>
            </span>
            <span className="flex items-center justify-between gap-1 border-t px-2 py-1.5 text-xs">
              {palette.name}
              {active ? <Check className="size-3.5" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  return (
    <label className="grid gap-1.5 text-[13px]">
      <span className="font-medium">{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="h-9 w-12 cursor-pointer rounded border border-border bg-white p-0.5" aria-label={label} />
        <Input
          value={text}
          onChange={(event) => {
            const next = event.target.value.trim();
            setText(next);
            const hex = next.startsWith("#") ? next : `#${next}`;
            if (isHex(hex)) onChange(hex.toLowerCase());
          }}
          className="w-28 font-mono"
          maxLength={7}
        />
      </span>
    </label>
  );
}

const SIDEBARS: { id: SidebarStyle; name: string; hint: string }[] = [
  { id: "dark", name: "Dark", hint: "The open page and dark panels in your navigation colour" },
  { id: "light", name: "Light", hint: "A white menu, with your main colour for highlights" },
  { id: "brand", name: "Main colour", hint: "The open page and dark panels in your main colour" },
];

const CORNERS: { id: Corners; name: string; radius: string }[] = [
  { id: "square", name: "Sharp", radius: "6px" },
  { id: "soft", name: "Soft", radius: "14px" },
  { id: "round", name: "Rounded", radius: "20px" },
];

export function LookAndFeel({ token, brand, logoUrl }: { token: string; brand: Brand; logoUrl: string | null }) {
  const save = useMutation(api.branding.saveBrand);
  const getUrl = useMutation(api.branding.logoUploadUrl);
  const saveLogo = useMutation(api.branding.saveLogo);
  const removeLogo = useMutation(api.branding.removeLogo);
  const [draft, setDraft] = useState<Brand>(brand);
  const [busy, setBusy] = useState(false);
  const saved = useRef(brand);
  useEffect(() => {
    saved.current = brand;
  }, [brand]);
  const changed = JSON.stringify(draft) !== JSON.stringify(brand);
  const problem = brandProblem(draft);

  // The whole app is the preview: show the draft while choosing, and put the saved colours back on leaving.
  useEffect(() => {
    applyBrand(draft, false);
  }, [draft]);
  useEffect(() => () => applyBrand(saved.current), []);

  async function onLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const storageId = await uploadLogo(() => getUrl({ token }), file);
      await saveLogo({ token, storageId });
      toast.success("Logo saved. It now appears in the top bar and on documents.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const sidebarBg = draft.sidebarStyle === "light" ? "#ffffff" : draft.sidebarStyle === "brand" ? draft.primary : draft.sidebar;

  return (
    <div className="grid max-w-5xl gap-5">
      <section className="rounded-xl border bg-white p-5">
        <h2 className="text-sm font-bold">Logo</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">Shown in the top bar and on invoices, quotes, statements and receipts. PNG, JPG, WebP or SVG, under 1 MB. A wide logo on a transparent background works best.</p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="flex h-20 w-48 items-center justify-center rounded-lg border border-dashed bg-white p-2">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- the practice's own uploaded logo
              <img src={logoUrl} alt="Practice logo" className="max-h-16 max-w-full object-contain" />
            ) : (
              <span className="text-xs text-muted-foreground">No logo yet</span>
            )}
          </div>
          <div className="flex h-20 w-48 flex-col overflow-hidden rounded-lg border" style={{ background: sidebarBg }} aria-label="How the menu looks">
            <span className="flex h-9 shrink-0 items-center border-b bg-white px-3">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- the practice's own uploaded logo
                <img src={logoUrl} alt="" className="max-h-6 max-w-[150px] object-contain" />
              ) : (
                <span className="text-[11px] text-muted-foreground">Your logo here</span>
              )}
            </span>
            <span className="grid gap-1.5 p-3">
              <span className="h-1.5 w-2/3 rounded-full opacity-70" style={{ background: readableOn(sidebarBg) }} />
              <span className="h-1.5 w-1/2 rounded-full opacity-40" style={{ background: readableOn(sidebarBg) }} />
            </span>
          </div>
          <div className="flex gap-2">
            <Button asChild disabled={busy}>
              <label className="cursor-pointer">
                <ImageUp /> {logoUrl ? "Replace logo" : "Upload logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(event) => void onLogo(event)} disabled={busy} />
              </label>
            </Button>
            {logoUrl ? (
              <Button
                variant="ghost"
                onClick={() =>
                  void removeLogo({ token })
                    .then(() => toast.success("Logo removed"))
                    .catch((error) => toast.error(errorText(error)))
                }
              >
                <Trash2 /> Remove
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Colours</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">Pick a combination or set your own. The whole app changes as you choose, so you can look around before saving.</p>
          </div>
          <div className="flex gap-2">
            {changed ? (
              <Button variant="ghost" onClick={() => setDraft(brand)}>
                Undo changes
              </Button>
            ) : null}
            <Button
              disabled={!changed || Boolean(problem) || busy}
              onClick={() => {
                setBusy(true);
                void save({ token, brand: draft })
                  .then(() => toast.success("Colours saved for everyone in the practice"))
                  .catch((error) => toast.error(errorText(error)))
                  .finally(() => setBusy(false));
              }}
            >
              Save colours
            </Button>
          </div>
        </div>
        <div className="mt-4">
          <PaletteGrid value={draft} onPick={setDraft} />
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-6 border-t pt-5">
          <ColourField label="Main colour (buttons, links, highlights)" value={draft.primary} onChange={(primary) => setDraft({ ...draft, palette: "custom", primary })} />
          <ColourField label="Navigation colour" value={draft.sidebar} onChange={(sidebar) => setDraft({ ...draft, palette: "custom", sidebar })} />
        </div>
        {problem ? <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{problem}</p> : null}

        <div className="mt-5 grid gap-5 border-t pt-5 md:grid-cols-2">
          <div>
            <p className="mb-2 text-[13px] font-medium">Navigation style</p>
            <div className="grid grid-cols-3 gap-2">
              {SIDEBARS.map((option) => {
                const bg = option.id === "light" ? "#ffffff" : option.id === "brand" ? draft.primary : draft.sidebar;
                const ink = readableOn(bg);
                return (
                  <button
                    key={option.id}
                    type="button"
                    title={option.hint}
                    onClick={() => setDraft({ ...draft, sidebarStyle: option.id })}
                    className={`overflow-hidden rounded-lg border text-left ${draft.sidebarStyle === option.id ? "border-foreground ring-2 ring-foreground/15" : "border-border"}`}
                  >
                    <span className="flex h-16">
                      <span className="flex w-2/5 flex-col gap-1.5 border-r p-2" style={{ background: bg }}>
                        <span className="h-1.5 rounded-full opacity-80" style={{ background: ink }} />
                        <span className="h-1.5 w-2/3 rounded-full opacity-40" style={{ background: ink }} />
                        <span className="h-1.5 w-3/4 rounded-full opacity-40" style={{ background: ink }} />
                      </span>
                      <span className="flex-1 bg-background p-2">
                        <span className="block h-2 w-1/2 rounded-full" style={{ background: draft.primary }} />
                      </span>
                    </span>
                    <span className="block border-t px-2 py-1.5 text-xs">{option.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Corners</p>
            <div className="grid grid-cols-3 gap-2">
              {CORNERS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, corners: option.id })}
                  className={`flex h-[94px] flex-col items-center justify-center gap-2 rounded-lg border text-xs ${draft.corners === option.id ? "border-foreground ring-2 ring-foreground/15" : "border-border"}`}
                >
                  <span className="h-8 w-14 border-2" style={{ borderRadius: option.radius, borderColor: draft.primary }} />
                  {option.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
