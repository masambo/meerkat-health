"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import { ChangeEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Download, FileUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Field, PageHeader } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadCsv, mapColumns, parseCsv, toIsoDate } from "@/lib/csv";
import { errorText, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";

const FIELDS = {
  firstName: ["firstname", "first", "name", "givenname", "forename", "forenames"],
  lastName: ["lastname", "surname", "familyname"],
  idNumber: ["idnumber", "id", "idno", "identitynumber", "nationalid", "passport"],
  dateOfBirth: ["dateofbirth", "dob", "birthdate", "born"],
  gender: ["gender", "sex"],
  phone: ["phone", "cell", "cellphone", "mobile", "telephone", "contactnumber"],
  email: ["email", "emailaddress"],
  address: ["address", "physicaladdress", "postaladdress"],
  fund: ["fund", "medicalaid", "scheme", "medicalscheme"],
  memberNumber: ["membernumber", "member", "memberno", "medicalaidnumber"],
  dependantCode: ["dependantcode", "dependant", "dependent", "dependentcode", "dep"],
  mainMemberName: ["mainmember", "mainmembername", "principalmember"],
  smsConsent: ["smsconsent", "sms", "smsreminders"],
};

const REQUIRED: (keyof typeof FIELDS)[] = ["firstName", "lastName", "idNumber", "dateOfBirth", "phone"];
const BATCH = 100;

type Row = {
  row: number;
  firstName: string;
  lastName: string;
  idNumber: string;
  dateOfBirth: string;
  gender?: string;
  phone: string;
  email?: string;
  address?: string;
  fund?: string;
  memberNumber?: string;
  dependantCode?: string;
  mainMemberName?: string;
  smsConsent?: boolean;
};

export default function PatientImportPage() {
  const { token } = useMe();
  const importMany = useMutation(api.patients.importMany);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [source, setSource] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ created: number; skipped: { row: number; reason: string }[] } | null>(null);

  const parsed = useMemo(() => {
    const rows = parseCsv(text);
    if (rows.length < 2) return null;
    const columns = mapColumns(rows[0], FIELDS);
    const missing = REQUIRED.filter((key) => columns[key] < 0);
    const records: Row[] = [];
    const problems: { row: number; reason: string }[] = [];
    rows.slice(1).forEach((cells, index) => {
      const row = index + 2;
      const cell = (key: keyof typeof FIELDS) => (columns[key] >= 0 ? (cells[columns[key]] ?? "").trim() : "");
      const dateOfBirth = toIsoDate(cell("dateOfBirth"));
      if (!dateOfBirth) {
        problems.push({ row, reason: `Date of birth "${cell("dateOfBirth")}" is not a date.` });
        return;
      }
      const sms = cell("smsConsent").toLowerCase();
      records.push({
        row,
        firstName: cell("firstName"),
        lastName: cell("lastName"),
        idNumber: cell("idNumber"),
        dateOfBirth,
        gender: cell("gender") || undefined,
        phone: cell("phone"),
        email: cell("email") || undefined,
        address: cell("address") || undefined,
        fund: cell("fund") || undefined,
        memberNumber: cell("memberNumber") || undefined,
        dependantCode: cell("dependantCode") || undefined,
        mainMemberName: cell("mainMemberName") || undefined,
        smsConsent: ["y", "yes", "true", "1"].includes(sms),
      });
    });
    return { header: rows[0], columns, missing, records, problems };
  }, [text]);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setText(await file.text());
  }

  async function run() {
    if (!token || !parsed || parsed.missing.length || !consent) return;
    setBusy(true);
    setProgress(0);
    let created = 0;
    const skipped = [...parsed.problems];
    try {
      for (let index = 0; index < parsed.records.length; index += BATCH) {
        const batch = parsed.records.slice(index, index + BATCH);
        const outcome = await importMany({
          token,
          today: localToday(),
          consentConfirmed: consent,
          source: source || fileName || "previous system",
          rows: batch,
        });
        created += outcome.created;
        skipped.push(...outcome.skipped);
        setProgress(Math.min(index + BATCH, parsed.records.length));
      }
      setResult({ created, skipped: skipped.sort((a, b) => a.row - b.row) });
      toast.success(`${created} patients imported`);
    } catch (error) {
      toast.error(errorText(error));
      setResult({ created, skipped });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl">
      <Link
        href="/patients"
        className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Patients
      </Link>
      <PageHeader
        eyebrow="Moving to Meerkat"
        title="Import patients"
        description="Bring your patient register over from your previous system as a CSV export. Patients already on the register, matched by ID number, are skipped."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv("meerkat-patient-template.csv", [
                ["First name", "Surname", "ID number", "Date of birth", "Gender", "Cell", "Email", "Address", "Medical aid", "Member number", "Dependant code", "Main member", "SMS consent"],
                ["Anna", "Shilongo", "85010100123", "1985-01-01", "F", "+264 81 555 0000", "", "Windhoek", "PSEMAS", "PSEMAS123456", "00", "Anna Shilongo", "yes"],
              ])
            }
          >
            <Download />
            Template
          </Button>
        }
      />

      <section className="rounded-lg border border-border bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Export file">
            <Button variant="outline" asChild className="justify-start">
              <label className="cursor-pointer">
                <FileUp />
                <span className="truncate">{fileName || "Choose CSV file"}</span>
                <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={onFile} />
              </label>
            </Button>
          </Field>
          <Field label="Previous system" hint="Recorded on each patient's consent history.">
            <Input value={source} onChange={(event) => setSource(event.target.value)} placeholder="e.g. Eminance" />
          </Field>
        </div>

        {parsed ? (
          <div className="mt-5 grid gap-4">
            <div className="rounded-md border border-border">
              <p className="border-b border-border bg-muted/50 px-3 py-2 text-[13px] font-bold">Columns found</p>
              <ul className="grid gap-x-4 gap-y-1 p-3 text-[13px] sm:grid-cols-3">
                {(Object.keys(FIELDS) as (keyof typeof FIELDS)[]).map((key) => {
                  const column = parsed.columns[key];
                  const required = REQUIRED.includes(key);
                  return (
                    <li key={key} className={column < 0 && required ? "text-red-700" : column < 0 ? "text-muted-foreground" : ""}>
                      {column >= 0 ? "✓" : required ? "✕" : "–"} {key.replace(/([A-Z])/g, " $1").toLowerCase()}
                      {column >= 0 ? <span className="text-muted-foreground"> ← {parsed.header[column]}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
            {parsed.missing.length ? (
              <p className="text-[13px] text-red-700">
                The file needs columns for: {parsed.missing.join(", ")}. Rename the headers or use the template.
              </p>
            ) : (
              <p className="text-[13px]">
                <span className="font-bold">{parsed.records.length}</span> patients ready to import
                {parsed.problems.length ? `, ${parsed.problems.length} rows with problems will be skipped` : ""}.
              </p>
            )}
            <label className="flex items-start gap-2 rounded-md bg-primary/8 p-3 text-[13px] leading-5">
              <input type="checkbox" className="mt-1" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>
                I confirm these patients consented to treatment and billing at this practice. SMS reminders are only
                switched on where the file says yes.
              </span>
            </label>
            <div className="flex items-center gap-3">
              <Button onClick={() => void run()} disabled={busy || !consent || parsed.missing.length > 0 || !parsed.records.length}>
                {busy ? `Importing ${progress} of ${parsed.records.length}…` : `Import ${parsed.records.length} patients`}
              </Button>
            </div>
          </div>
        ) : text ? (
          <p className="mt-4 text-[13px] text-red-700">The file needs a header row and at least one patient.</p>
        ) : null}
      </section>

      {result ? (
        <section className="mt-5 rounded-lg border border-border bg-white p-5">
          <h2 className="text-[15px] font-bold">
            {result.created} imported · {result.skipped.length} skipped
          </h2>
          {result.skipped.length ? (
            <>
              <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto text-[13px]">
                {result.skipped.map((item) => (
                  <li key={`${item.row}-${item.reason}`}>
                    <span className="text-muted-foreground">Row {item.row}:</span> {item.reason}
                  </li>
                ))}
              </ul>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => downloadCsv("skipped-patients.csv", [["Row", "Reason"], ...result.skipped.map((item) => [item.row, item.reason])])}
              >
                <Download />
                Download skipped rows
              </Button>
            </>
          ) : null}
          <Button size="sm" className="mt-3 ml-2" asChild>
            <Link href="/patients">Open the register</Link>
          </Button>
        </section>
      ) : null}
    </div>
  );
}
