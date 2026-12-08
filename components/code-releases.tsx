"use client";

import { useMutation, useQuery } from "convex/react";
import { ChangeEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mapColumns, parseCsv, toCents } from "@/lib/csv";
import { errorText, formatDay, formatWhen, localToday } from "@/lib/format";

const FIELDS = {
  code: ["code", "tariffcode", "tariff", "icd10", "icd10code", "icdcode", "nappi", "nappicode", "itemcode"],
  description: ["description", "desc", "name", "shortdescription", "longdescription", "productname", "text"],
  price: ["price", "amount", "rate", "fee", "benchmark", "sep", "singleexitprice", "unitprice"],
  qualification: ["qualification", "discipline", "speciality", "specialty"],
  active: ["active", "valid", "status", "validclinical"],
};
const TYPES = { tariff: "Tariff codes", icd10: "ICD-10 codes", medicine: "Medicines (NAPPI)" } as const;
const BATCH = 400;

export function CodeReleases({ token, canEdit }: { token: string; canEdit: boolean }) {
  const releases = useQuery(api.codes.releases, { token });
  const startRelease = useMutation(api.codes.startRelease);
  const importBatch = useMutation(api.codes.importBatch);
  const finishRelease = useMutation(api.codes.finishRelease);
  const [type, setType] = useState<keyof typeof TYPES>("icd10");
  const [source, setSource] = useState("");
  const [version, setVersion] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(localToday());
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  const parsed = useMemo(() => {
    const rows = parseCsv(text);
    if (rows.length < 2) return null;
    const columns = mapColumns(rows[0], FIELDS);
    if (columns.code < 0 || columns.description < 0) return { error: "The file needs code and description columns.", rows: [] };
    const out = rows.slice(1).flatMap((cells) => {
      const code = cells[columns.code]?.trim();
      const description = cells[columns.description]?.trim();
      if (!code || !description) return [];
      const price = columns.price >= 0 ? toCents(cells[columns.price] ?? "") : null;
      const activeCell = columns.active >= 0 ? (cells[columns.active] ?? "").trim().toLowerCase() : "";
      return [
        {
          code,
          description,
          benchmarkCents: price !== null && price >= 0 ? price : undefined,
          qualification: columns.qualification >= 0 ? cells[columns.qualification]?.trim() || undefined : undefined,
          active: activeCell ? !["n", "no", "false", "0", "inactive", "invalid"].includes(activeCell) : undefined,
        },
      ];
    });
    return { error: "", rows: out };
  }, [text]);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
  }

  async function run() {
    if (!parsed?.rows.length) return;
    setBusy(true);
    setProgress(0);
    try {
      const releaseId = await startRelease({ token, type, source, version, effectiveFrom });
      let added = 0;
      let updated = 0;
      for (let index = 0; index < parsed.rows.length; index += BATCH) {
        const result = await importBatch({ token, releaseId, rows: parsed.rows.slice(index, index + BATCH) });
        added += result.added;
        updated += result.updated;
        setProgress(Math.min(index + BATCH, parsed.rows.length));
      }
      await finishRelease({ token, releaseId });
      toast.success(`${added} codes added, ${updated} updated`);
      setText("");
      setFileName("");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-border bg-white">
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-[15px] font-bold">Code releases</h2>
        <p className="text-[13px] text-muted-foreground">
          Licensed code files loaded into the claim checks: Namaf tariffs, ICD-10, and NAPPI. Each release is kept so a
          check can be traced to the file it used.
        </p>
      </div>
      {releases && releases.length ? (
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border">
              <th className="px-5">Release</th>
              <th className="px-3">Effective</th>
              <th className="px-3 text-right">Added</th>
              <th className="px-3 text-right">Updated</th>
              <th className="px-5">Loaded</th>
            </tr>
          </thead>
          <tbody>
            {releases.map((release) => (
              <tr key={release._id} className="border-b border-border">
                <td className="px-5">
                  <span className="font-bold">
                    {release.source} {release.version}
                  </span>
                  <span className="block text-xs text-muted-foreground">{TYPES[release.type]}</span>
                </td>
                <td className="px-3">{formatDay(release.effectiveFrom, "short")}</td>
                <td className="px-3 text-right">{release.added}</td>
                <td className="px-3 text-right">{release.updated}</td>
                <td className="px-5 text-xs text-muted-foreground">{formatWhen(release.importedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="px-5 py-4 text-[13px] text-amber-900">
          No licensed release loaded. Claim checks are using the pilot sample codes.
        </p>
      )}
      {canEdit ? (
        <div className="grid gap-3 border-t border-border px-5 py-4">
          <p className="text-[13px] font-bold">Load a release</p>
          <div className="grid min-w-0 gap-3 sm:grid-cols-4">
            <Field label="Code set">
              <select className={selectClass} value={type} onChange={(event) => setType(event.target.value as keyof typeof TYPES)}>
                {Object.entries(TYPES).map(([value, title]) => (
                  <option key={value} value={value}>
                    {title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Publisher">
              <Input value={source} onChange={(event) => setSource(event.target.value)} placeholder="Namaf" />
            </Field>
            <Field label="Version">
              <Input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="2027" />
            </Field>
            <Field label="Effective from">
              <Input type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" asChild>
              <label className="cursor-pointer">
                <FileUp />
                {fileName || "Choose CSV file"}
                <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={onFile} />
              </label>
            </Button>
            {parsed ? (
              <span className={`text-[13px] ${parsed.error ? "text-red-700" : ""}`}>
                {parsed.error || `${parsed.rows.length} codes found`}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">Columns: code, description, and optionally price, qualification, active.</span>
            )}
          </div>
          <div>
            <Button
              size="sm"
              disabled={busy || !parsed?.rows.length || !source.trim() || !version.trim()}
              onClick={() => void run()}
            >
              {busy ? `Loading ${progress} of ${parsed?.rows.length}…` : "Load release"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Load only files the practice or Meerkat is licensed to use. Codes already in the list are updated in place;
            codes missing from the file are left as they are.
          </p>
        </div>
      ) : null}
    </section>
  );
}
