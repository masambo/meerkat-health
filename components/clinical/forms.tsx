"use client";

import { FormEvent, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { RecordContent, RecordType } from "@/convex/lib/records";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addDays, localToday, nad, parseNad } from "@/lib/format";
import { CONDITIONS, bmi, flag } from "./view";
import { FieldDef, FieldInputs } from "@/components/custom/fields";

type Of<T extends RecordType> = Extract<RecordContent, { type: T }>;
export type Tariff = { code: string; description: string; price: number };

export type FormProps = {
  type: RecordType;
  initial?: RecordContent;
  toothChart?: Of<"tooth_chart"> | null;
  tariffs: Tariff[];
  diagnosis?: string;
  visitDate?: string;
  busy: boolean;
  onSubmit: (content: RecordContent) => void;
  template?: CustomTemplate;
  quoteValidDays?: number;
};

export type CustomTemplate = { id: string; name: string; fields: FieldDef[]; printable: boolean };

function CustomForm({ initial, template, busy, onSubmit }: FormProps) {
  const previous = initial?.type === "custom" ? initial.values : [];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries((template?.fields ?? []).map((field) => [field.key, previous.find((row) => row.label === field.label)?.value ?? ""])),
  );
  if (!template) return <p className="text-[13px] text-muted-foreground">This form is no longer in use.</p>;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!template) return;
    onSubmit({
      type: "custom",
      templateId: template.id,
      title: template.name,
      values: template.fields.map((field) => ({
        label: field.label,
        value: field.type === "checkbox" ? (values[field.key] === "yes" ? "Yes" : "No") : (values[field.key] ?? "").trim(),
        unit: field.unit || undefined,
      })),
    });
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <FieldInputs fields={template.fields} values={values} onChange={setValues} />
      <div className="flex justify-end border-t pt-4">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : `Save ${template.name.toLowerCase()}`}
        </Button>
      </div>
    </form>
  );
}

const clean = (value: string) => (value.trim() ? value.trim() : undefined);
const number = (value: string) => {
  const parsed = Number(value.replace(",", "."));
  return value.trim() && Number.isFinite(parsed) ? parsed : undefined;
};
const show = (value: number | string | undefined) => (value === undefined ? "" : String(value));

function Actions({ busy, label = "Save record" }: { busy: boolean; label?: string }) {
  return (
    <div className="flex justify-end gap-2 border-t pt-4">
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : label}
      </Button>
    </div>
  );
}

/* ---------- Simple forms, described as field lists ---------- */

type Spec = {
  key: string;
  label: string;
  kind: "number" | "text" | "area" | "date" | "check";
  required?: boolean;
  unit?: string;
  wide?: boolean;
  placeholder?: string;
};

const SPECS: Partial<Record<RecordType, Spec[]>> = {
  vitals: [
    { key: "systolic", label: "Systolic", kind: "number", unit: "mmHg" },
    { key: "diastolic", label: "Diastolic", kind: "number", unit: "mmHg" },
    { key: "pulse", label: "Pulse", kind: "number", unit: "/min" },
    { key: "temperature", label: "Temperature", kind: "number", unit: "°C" },
    { key: "respiratoryRate", label: "Respiratory rate", kind: "number", unit: "/min" },
    { key: "spo2", label: "SpO₂", kind: "number", unit: "%" },
    { key: "weightKg", label: "Weight", kind: "number", unit: "kg" },
    { key: "heightCm", label: "Height", kind: "number", unit: "cm" },
    { key: "glucose", label: "Glucose", kind: "number", unit: "mmol/L" },
    { key: "note", label: "Note", kind: "text", wide: true },
  ],
  soap: [
    { key: "subjective", label: "Subjective", kind: "area", required: true, wide: true, placeholder: "What the patient reports" },
    { key: "objective", label: "Objective", kind: "area", required: true, wide: true, placeholder: "Examination findings" },
    { key: "assessment", label: "Assessment", kind: "area", required: true, wide: true, placeholder: "Working diagnosis" },
    { key: "plan", label: "Plan", kind: "area", required: true, wide: true, placeholder: "Treatment, follow-up, referrals" },
  ],
  sick_note: [
    { key: "from", label: "First day off", kind: "date", required: true },
    { key: "to", label: "Last day off", kind: "date", required: true },
    { key: "showDiagnosis", label: "Show the diagnosis on the certificate (patient consent)", kind: "check", wide: true },
    { key: "diagnosis", label: "Diagnosis", kind: "text", wide: true },
    { key: "comment", label: "Comment", kind: "text", wide: true, placeholder: "For example: light duty for a further week" },
  ],
  radiology_report: [
    { key: "study", label: "Study", kind: "text", required: true, wide: true, placeholder: "Chest X-ray, PA and lateral" },
    { key: "clinicalHistory", label: "Clinical history", kind: "text", wide: true },
    { key: "technique", label: "Technique", kind: "text", wide: true },
    { key: "findings", label: "Findings", kind: "area", required: true, wide: true },
    { key: "impression", label: "Impression", kind: "area", required: true, wide: true },
  ],
  physio_session: [
    { key: "treatment", label: "Treatment given", kind: "area", required: true, wide: true },
    { key: "painBefore", label: "Pain before (0–10)", kind: "number" },
    { key: "painAfter", label: "Pain after (0–10)", kind: "number" },
    { key: "rangeOfMotion", label: "Range of motion", kind: "text", wide: true },
    { key: "homeExercises", label: "Home exercises", kind: "area", wide: true },
  ],
  letter: [
    { key: "to", label: "To", kind: "text", required: true, wide: true, placeholder: "Dr N. Shikongo, physician" },
    { key: "regarding", label: "Regarding", kind: "text", wide: true },
    { key: "body", label: "Letter", kind: "area", required: true, wide: true },
  ],
};

function SpecForm({ type, initial, diagnosis, visitDate, busy, onSubmit }: FormProps) {
  const specs = SPECS[type] ?? [];
  const today = visitDate ?? localToday();
  const start = (initial ?? {}) as Record<string, unknown>;
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(
      specs.map((spec) => {
        const value = start[spec.key];
        if (spec.kind === "check") return [spec.key, Boolean(value)];
        if (value !== undefined) return [spec.key, String(value)];
        if (type === "sick_note" && spec.key === "from") return [spec.key, today];
        if (type === "sick_note" && spec.key === "to") return [spec.key, addDays(today, 1)];
        if (type === "sick_note" && spec.key === "diagnosis") return [spec.key, diagnosis ?? ""];
        return [spec.key, ""];
      }),
    ),
  );
  const set = (key: string, value: string | boolean) => setValues((current) => ({ ...current, [key]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const content: Record<string, unknown> = { type };
    for (const spec of specs) {
      const value = values[spec.key];
      if (spec.kind === "check") content[spec.key] = Boolean(value);
      else if (spec.kind === "number") content[spec.key] = number(String(value));
      else content[spec.key] = spec.required ? String(value).trim() : clean(String(value));
    }
    onSubmit(content as RecordContent);
  }

  const index = type === "vitals" ? bmi(number(String(values.weightKg)), number(String(values.heightCm))) : null;
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className={`grid gap-3 ${type === "vitals" ? "grid-cols-3" : "grid-cols-2"}`}>
        {specs.map((spec) => {
          const wide = spec.wide ? (type === "vitals" ? "col-span-3" : "col-span-2") : "";
          if (spec.kind === "check")
            return (
              <label key={spec.key} className={`flex items-center gap-2 text-[13px] ${wide}`}>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={Boolean(values[spec.key])}
                  onChange={(event) => set(spec.key, event.target.checked)}
                />
                {spec.label}
              </label>
            );
          const common = {
            value: String(values[spec.key]),
            required: spec.required && type !== "soap",
            placeholder: spec.placeholder,
            onChange: (event: { target: { value: string } }) => set(spec.key, event.target.value),
          };
          return (
            <div key={spec.key} className={wide}>
              <Field label={spec.unit ? `${spec.label} (${spec.unit})` : spec.label}>
                {spec.kind === "area" ? (
                  <Textarea rows={type === "letter" ? 9 : 3} {...common} />
                ) : (
                  <Input
                    type={spec.kind === "date" ? "date" : "text"}
                    inputMode={spec.kind === "number" ? "decimal" : undefined}
                    {...common}
                  />
                )}
              </Field>
            </div>
          );
        })}
      </div>
      {index ? <p className="text-[13px] text-muted-foreground">BMI {index.toFixed(1)}</p> : null}
      <Actions busy={busy} />
    </form>
  );
}

/* ---------- Prescription ---------- */

type Medicine = Of<"prescription">["items"][number];
const blankMedicine = (): Medicine => ({ medicine: "", strength: "", dose: "", frequency: "", duration: "", quantity: "" });
const FREQUENCIES = ["Once daily", "Twice daily", "Three times daily", "Four times daily", "At night", "Every 4–6 hours as needed", "Weekly"];

function PrescriptionForm({ initial, busy, onSubmit }: FormProps) {
  const start = initial?.type === "prescription" ? initial : null;
  const [items, setItems] = useState<Medicine[]>(start?.items ?? [blankMedicine()]);
  const [note, setNote] = useState(start?.note ?? "");
  const update = (index: number, patch: Partial<Medicine>) =>
    setItems((rows) => rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          type: "prescription",
          note: clean(note),
          items: items.map((item) => ({
            medicine: item.medicine.trim(),
            strength: clean(item.strength ?? ""),
            dose: item.dose.trim(),
            frequency: item.frequency.trim(),
            duration: item.duration.trim(),
            quantity: clean(item.quantity ?? ""),
            repeats: item.repeats || undefined,
          })),
        });
      }}
    >
      <datalist id="frequencies">
        {FREQUENCIES.map((frequency) => (
          <option key={frequency} value={frequency} />
        ))}
      </datalist>
      {items.map((item, index) => (
        <fieldset key={index} className="grid grid-cols-6 gap-2 rounded-lg border p-3">
          <legend className="px-1 text-xs text-muted-foreground">Item {index + 1}</legend>
          <div className="col-span-4"><Field label="Medicine"><Input placeholder="Medicine" required value={item.medicine} onChange={(event) => update(index, { medicine: event.target.value })} /></Field></div>
          <div className="col-span-2"><Field label="Strength"><Input placeholder="500 mg" value={item.strength ?? ""} onChange={(event) => update(index, { strength: event.target.value })} /></Field></div>
          <div className="col-span-2"><Field label="Dose"><Input placeholder="1 tablet" required value={item.dose} onChange={(event) => update(index, { dose: event.target.value })} /></Field></div>
          <div className="col-span-2"><Field label="How often"><Input list="frequencies" placeholder="Twice daily" required value={item.frequency} onChange={(event) => update(index, { frequency: event.target.value })} /></Field></div>
          <div className="col-span-2"><Field label="Duration"><Input placeholder="5 days" required value={item.duration} onChange={(event) => update(index, { duration: event.target.value })} /></Field></div>
          <div className="col-span-2"><Field label="Quantity"><Input placeholder="30" value={item.quantity ?? ""} onChange={(event) => update(index, { quantity: event.target.value })} /></Field></div>
          <div className="col-span-2">
            <Field label="Repeats">
              <Input
                placeholder="0"
                inputMode="numeric"
                value={show(item.repeats)}
                onChange={(event) => update(index, { repeats: number(event.target.value) })}
              />
            </Field>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="col-span-2 self-end justify-self-end text-muted-foreground"
            disabled={items.length === 1}
            onClick={() => setItems((rows) => rows.filter((_, at) => at !== index))}
          >
            <Trash2 /> Remove
          </Button>
        </fieldset>
      ))}
      <Button type="button" variant="outline" className="w-fit" onClick={() => setItems((rows) => [...rows, blankMedicine()])}>
        <Plus /> Add medicine
      </Button>
      <Field label="Note to the pharmacist">
        <Input value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
      <Actions busy={busy} label="Save prescription" />
    </form>
  );
}

/* ---------- Dental chart ---------- */

export const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
type ToothEntry = Of<"tooth_chart">["teeth"][number];

export function ToothGrid({
  teeth,
  onTooth,
  selected,
}: {
  teeth: ToothEntry[];
  onTooth?: (tooth: number) => void;
  selected?: number | null;
}) {
  const byTooth = new Map(teeth.map((entry) => [entry.tooth, entry]));
  const row = (numbers: number[]) => (
    <div className="grid grid-cols-16 gap-1">
      {numbers.map((tooth, index) => {
        const entry = byTooth.get(tooth);
        const condition = entry ? CONDITIONS[entry.condition] : undefined;
        return (
          <button
            key={tooth}
            type="button"
            disabled={!onTooth}
            title={entry ? `${tooth}: ${condition?.label ?? entry.condition}${entry.surfaces ? ` (${entry.surfaces})` : ""}` : String(tooth)}
            onClick={() => onTooth?.(tooth)}
            className={`flex h-10 flex-col items-center justify-center rounded-md border text-[11px] tabular-nums transition-colors disabled:cursor-default ${
              index === 8 ? "ml-1.5" : ""
            } ${selected === tooth ? "ring-2 ring-primary" : ""} ${entry?.condition === "missing" ? "border-dashed opacity-60" : ""}`}
            style={condition ? { background: `${condition.color}1a`, borderColor: condition.color, color: condition.color } : undefined}
          >
            <span className="font-bold">{tooth}</span>
            {entry?.surfaces ? <span className="text-[9px] leading-none">{entry.surfaces}</span> : null}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="grid gap-1.5 overflow-x-auto">
      <div className="flex justify-between px-1 text-[10px] text-muted-foreground">
        <span>Patient right</span>
        <span>Upper</span>
        <span>Patient left</span>
      </div>
      {row(UPPER)}
      <div className="border-t border-dashed" />
      {row(LOWER)}
      <div className="text-center text-[10px] text-muted-foreground">Lower</div>
    </div>
  );
}

function ToothChartForm({ initial, toothChart, busy, onSubmit }: FormProps) {
  const start = initial?.type === "tooth_chart" ? initial : toothChart;
  const [teeth, setTeeth] = useState<ToothEntry[]>(start?.teeth ?? []);
  const [brush, setBrush] = useState("caries");
  const [selected, setSelected] = useState<number | null>(null);
  const current = teeth.find((entry) => entry.tooth === selected);

  function apply(tooth: number) {
    setSelected(tooth);
    setTeeth((rows) => {
      const existing = rows.find((entry) => entry.tooth === tooth);
      if (brush === "clear") return rows.filter((entry) => entry.tooth !== tooth);
      if (existing?.condition === brush) return rows;
      return [...rows.filter((entry) => entry.tooth !== tooth), { tooth, condition: brush, surfaces: existing?.surfaces, note: existing?.note }];
    });
  }
  const patch = (value: Partial<ToothEntry>) =>
    setTeeth((rows) => rows.map((entry) => (entry.tooth === selected ? { ...entry, ...value } : entry)));

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          type: "tooth_chart",
          teeth: teeth.map((entry) => ({ ...entry, surfaces: clean(entry.surfaces ?? ""), note: clean(entry.note ?? "") })),
        });
      }}
    >
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(CONDITIONS).map(([key, condition]) => (
          <button
            key={key}
            type="button"
            onClick={() => setBrush(key)}
            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${brush === key ? "text-white" : ""}`}
            style={{ borderColor: condition.color, background: brush === key ? condition.color : undefined, color: brush === key ? undefined : condition.color }}
          >
            {condition.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setBrush("clear")}
          className={`rounded-full border px-2.5 py-1 text-xs ${brush === "clear" ? "bg-foreground text-background" : ""}`}
        >
          Clear
        </button>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Choose a finding, then click the teeth it applies to. FDI numbering, viewed facing the patient.</p>
      <ToothGrid teeth={teeth} onTooth={apply} selected={selected} />
      {current ? (
        <div className="grid grid-cols-[auto_1fr_2fr] items-end gap-2 rounded-lg bg-muted/60 p-3">
          <span className="pb-2 text-[13px] font-bold">Tooth {current.tooth}</span>
          <Field label="Surfaces">
            <Input placeholder="MODBL" value={current.surfaces ?? ""} onChange={(event) => patch({ surfaces: event.target.value.toUpperCase() })} />
          </Field>
          <Field label="Note">
            <Input value={current.note ?? ""} onChange={(event) => patch({ note: event.target.value })} />
          </Field>
        </div>
      ) : null}
      <Actions busy={busy} label="Save chart" />
    </form>
  );
}

/* ---------- Treatment plan and quote ---------- */

type PlanRow = { tooth: string; tariffCode: string; description: string; fee: string; done: boolean };

function TreatmentPlanForm({ initial, toothChart, tariffs, busy, onSubmit, quoteValidDays = 30 }: FormProps) {
  const start = initial?.type === "treatment_plan" ? initial : null;
  const [rows, setRows] = useState<PlanRow[]>(
    start?.items.map((item) => ({
      tooth: show(item.tooth),
      tariffCode: item.tariffCode ?? "",
      description: item.description,
      fee: (item.fee / 100).toFixed(2),
      done: item.done,
    })) ?? [{ tooth: "", tariffCode: "", description: "", fee: "", done: false }],
  );
  const [validUntil, setValidUntil] = useState(start?.validUntil ?? addDays(localToday(), quoteValidDays));
  const [note, setNote] = useState(start?.note ?? "");
  const update = (index: number, patch: Partial<PlanRow>) =>
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const total = rows.reduce((sum, row) => sum + (parseNad(row.fee) ?? 0), 0);
  const fromChart = (toothChart?.teeth ?? []).filter((entry) => ["caries", "extract", "fracture", "root_canal"].includes(entry.condition));

  function addFromChart() {
    const suggestions: Record<string, string> = {
      caries: "Restoration",
      extract: "Extraction",
      fracture: "Crown or restoration",
      root_canal: "Root canal treatment",
    };
    setRows((current) => [
      ...current.filter((row) => row.description || row.tariffCode),
      ...fromChart
        .filter((entry) => !current.some((row) => row.tooth === String(entry.tooth)))
        .map((entry) => ({
          tooth: String(entry.tooth),
          tariffCode: "",
          description: `${suggestions[entry.condition]}${entry.surfaces ? ` (${entry.surfaces})` : ""}`,
          fee: "",
          done: false,
        })),
    ]);
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          type: "treatment_plan",
          validUntil,
          note: clean(note),
          items: rows.map((row) => ({
            tooth: number(row.tooth),
            tariffCode: clean(row.tariffCode),
            description: row.description.trim(),
            fee: parseNad(row.fee || "0") ?? -1,
            done: row.done,
          })),
        });
      }}
    >
      <div className="grid gap-2">
        <div className="grid grid-cols-[4rem_9rem_1fr_6.5rem_3rem_2rem] gap-2 text-xs text-muted-foreground">
          <span>Tooth</span>
          <span>Tariff</span>
          <span>Treatment</span>
          <span>Fee (N$)</span>
          <span>Done</span>
          <span />
        </div>
        {rows.map((row, index) => (
          <div key={index} className="grid grid-cols-[4rem_9rem_1fr_6.5rem_3rem_2rem] items-center gap-2">
            <Input inputMode="numeric" placeholder="—" value={row.tooth} onChange={(event) => update(index, { tooth: event.target.value })} />
            <select
              className={selectClass}
              value={row.tariffCode}
              onChange={(event) => {
                const tariff = tariffs.find((item) => item.code === event.target.value);
                update(index, {
                  tariffCode: event.target.value,
                  description: row.description || tariff?.description || "",
                  fee: tariff ? (tariff.price / 100).toFixed(2) : row.fee,
                });
              }}
            >
              <option value="">None</option>
              {tariffs.map((tariff) => (
                <option key={tariff.code} value={tariff.code}>
                  {tariff.code} · {tariff.description}
                </option>
              ))}
            </select>
            <Input required value={row.description} onChange={(event) => update(index, { description: event.target.value })} />
            <Input inputMode="decimal" className="text-right" value={row.fee} onChange={(event) => update(index, { fee: event.target.value })} />
            <input type="checkbox" aria-label="Done" className="size-4 justify-self-center accent-primary" checked={row.done} onChange={(event) => update(index, { done: event.target.checked })} />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Remove treatment"
              disabled={rows.length === 1}
              onClick={() => setRows((current) => current.filter((_, at) => at !== index))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, { tooth: "", tariffCode: "", description: "", fee: "", done: false }])}>
          <Plus /> Add treatment
        </Button>
        {fromChart.length ? (
          <Button type="button" variant="ghost" onClick={addFromChart}>
            Add {fromChart.length} from tooth chart
          </Button>
        ) : null}
        <span className="ml-auto text-[13px]">
          Estimated total <b className="tabular-nums">{nad(total)}</b>
        </span>
      </div>
      <div className="grid grid-cols-[10rem_1fr] gap-3">
        <Field label="Quote valid until">
          <Input type="date" required value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
        </Field>
        <Field label="Note for the patient">
          <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Fund approval may be needed before treatment." />
        </Field>
      </div>
      <Actions busy={busy} label="Save plan" />
    </form>
  );
}

/* ---------- Refraction ---------- */

type Eye = Of<"refraction">["right"];
const EYE_FIELDS: (keyof Eye)[] = ["sph", "cyl", "axis", "add", "va"];

function RefractionForm({ initial, busy, onSubmit }: FormProps) {
  const start = initial?.type === "refraction" ? initial : null;
  const [right, setRight] = useState<Eye>(start?.right ?? {});
  const [left, setLeft] = useState<Eye>(start?.left ?? {});
  const [extra, setExtra] = useState({
    pd: start?.pd ?? "",
    iopRight: start?.iopRight ?? "",
    iopLeft: start?.iopLeft ?? "",
    lens: start?.lens ?? "",
    note: start?.note ?? "",
  });
  const eyeRow = (label: string, value: Eye, set: (eye: Eye) => void) => (
    <>
      <span className="self-center text-[13px] font-bold">{label}</span>
      {EYE_FIELDS.map((key) => (
        <Input
          key={key}
          aria-label={`${label} ${key}`}
          className="text-center tabular-nums"
          placeholder={key === "va" ? "6/6" : key === "axis" ? "0–180" : "+0.00"}
          value={value[key] ?? ""}
          onChange={(event) => set({ ...value, [key]: event.target.value })}
        />
      ))}
    </>
  );
  const tidy = (eye: Eye): Eye => Object.fromEntries(EYE_FIELDS.map((key) => [key, clean(eye[key] ?? "")]));

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          type: "refraction",
          right: tidy(right),
          left: tidy(left),
          pd: clean(extra.pd),
          iopRight: clean(extra.iopRight),
          iopLeft: clean(extra.iopLeft),
          lens: clean(extra.lens),
          note: clean(extra.note),
        });
      }}
    >
      <div className="grid grid-cols-[5rem_repeat(5,1fr)] gap-2">
        <span />
        {["Sph", "Cyl", "Axis", "Add", "VA"].map((heading) => (
          <span key={heading} className="text-center text-xs text-muted-foreground">
            {heading}
          </span>
        ))}
        {eyeRow("Right", right, setRight)}
        {eyeRow("Left", left, setLeft)}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="PD (mm)">
          <Input value={extra.pd} onChange={(event) => setExtra({ ...extra, pd: event.target.value })} />
        </Field>
        <Field label="IOP right (mmHg)">
          <Input value={extra.iopRight} onChange={(event) => setExtra({ ...extra, iopRight: event.target.value })} />
        </Field>
        <Field label="IOP left (mmHg)">
          <Input value={extra.iopLeft} onChange={(event) => setExtra({ ...extra, iopLeft: event.target.value })} />
        </Field>
        <div className="col-span-3">
          <Field label="Lens recommendation">
            <Input
              list="lenses"
              placeholder="Single vision, distance"
              value={extra.lens}
              onChange={(event) => setExtra({ ...extra, lens: event.target.value })}
            />
          </Field>
          <datalist id="lenses">
            {["Single vision, distance", "Single vision, reading", "Bifocal", "Multifocal (progressive)", "Contact lenses"].map((lens) => (
              <option key={lens} value={lens} />
            ))}
          </datalist>
        </div>
        <div className="col-span-3">
          <Field label="Note">
            <Input value={extra.note} onChange={(event) => setExtra({ ...extra, note: event.target.value })} />
          </Field>
        </div>
      </div>
      <Actions busy={busy} label="Save refraction" />
    </form>
  );
}

/* ---------- Lab results ---------- */

type LabRow = { analyte: string; value: string; unit: string; low: string; high: string };
const PANELS: Record<string, LabRow[]> = {
  "Full blood count": [
    { analyte: "Haemoglobin", value: "", unit: "g/dL", low: "12", high: "17" },
    { analyte: "White cell count", value: "", unit: "×10⁹/L", low: "4", high: "11" },
    { analyte: "Platelets", value: "", unit: "×10⁹/L", low: "150", high: "400" },
  ],
  "Urea and electrolytes": [
    { analyte: "Sodium", value: "", unit: "mmol/L", low: "135", high: "145" },
    { analyte: "Potassium", value: "", unit: "mmol/L", low: "3.5", high: "5.1" },
    { analyte: "Urea", value: "", unit: "mmol/L", low: "2.5", high: "7.8" },
    { analyte: "Creatinine", value: "", unit: "µmol/L", low: "60", high: "110" },
  ],
  "Lipid profile": [
    { analyte: "Total cholesterol", value: "", unit: "mmol/L", low: "", high: "5.0" },
    { analyte: "LDL cholesterol", value: "", unit: "mmol/L", low: "", high: "3.0" },
    { analyte: "HDL cholesterol", value: "", unit: "mmol/L", low: "1.0", high: "" },
    { analyte: "Triglycerides", value: "", unit: "mmol/L", low: "", high: "1.7" },
  ],
  HbA1c: [{ analyte: "HbA1c", value: "", unit: "%", low: "", high: "6.5" }],
};
const blankLab = (): LabRow => ({ analyte: "", value: "", unit: "", low: "", high: "" });

function LabResultsForm({ initial, busy, onSubmit }: FormProps) {
  const start = initial?.type === "lab_results" ? initial : null;
  const [test, setTest] = useState(start?.test ?? "");
  const [rows, setRows] = useState<LabRow[]>(
    start?.rows.map((row) => ({ analyte: row.analyte, value: row.value, unit: row.unit ?? "", low: show(row.low), high: show(row.high) })) ?? [blankLab()],
  );
  const [comment, setComment] = useState(start?.comment ?? "");
  const update = (index: number, patch: Partial<LabRow>) =>
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          type: "lab_results",
          test: test.trim(),
          comment: clean(comment),
          rows: rows.map((row) => ({
            analyte: row.analyte.trim(),
            value: row.value.trim(),
            unit: clean(row.unit),
            low: number(row.low),
            high: number(row.high),
          })),
        });
      }}
    >
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <Field label="Test or panel">
          <Input required value={test} onChange={(event) => setTest(event.target.value)} />
        </Field>
        <select
          className={selectClass}
          value=""
          aria-label="Load a panel"
          onChange={(event) => {
            const panel = PANELS[event.target.value];
            if (!panel) return;
            setTest(event.target.value);
            setRows(panel.map((row) => ({ ...row })));
          }}
        >
          <option value="">Load a panel…</option>
          {Object.keys(PANELS).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <div className="grid grid-cols-[1fr_6rem_5.5rem_4.5rem_4.5rem_1.5rem_2rem] gap-2 text-xs text-muted-foreground">
          <span>Analyte</span>
          <span>Result</span>
          <span>Unit</span>
          <span>Low</span>
          <span>High</span>
          <span />
          <span />
        </div>
        {rows.map((row, index) => {
          const mark = flag(row.value, number(row.low), number(row.high));
          return (
            <div key={index} className="grid grid-cols-[1fr_6rem_5.5rem_4.5rem_4.5rem_1.5rem_2rem] items-center gap-2">
              <Input required value={row.analyte} onChange={(event) => update(index, { analyte: event.target.value })} />
              <Input required className="tabular-nums" value={row.value} onChange={(event) => update(index, { value: event.target.value })} />
              <Input value={row.unit} onChange={(event) => update(index, { unit: event.target.value })} />
              <Input inputMode="decimal" value={row.low} onChange={(event) => update(index, { low: event.target.value })} />
              <Input inputMode="decimal" value={row.high} onChange={(event) => update(index, { high: event.target.value })} />
              <span className="text-center text-xs font-bold text-red-700">{mark}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove result"
                disabled={rows.length === 1}
                onClick={() => setRows((current) => current.filter((_, at) => at !== index))}
              >
                <Trash2 />
              </Button>
            </div>
          );
        })}
      </div>
      <Button type="button" variant="outline" className="w-fit" onClick={() => setRows((current) => [...current, blankLab()])}>
        <Plus /> Add result
      </Button>
      <Field label="Comment">
        <Textarea rows={2} value={comment} onChange={(event) => setComment(event.target.value)} />
      </Field>
      <Actions busy={busy} label="Save results" />
    </form>
  );
}

export function RecordForm(props: FormProps) {
  switch (props.type) {
    case "prescription":
      return <PrescriptionForm {...props} />;
    case "tooth_chart":
      return <ToothChartForm {...props} />;
    case "treatment_plan":
      return <TreatmentPlanForm {...props} />;
    case "refraction":
      return <RefractionForm {...props} />;
    case "lab_results":
      return <LabResultsForm {...props} />;
    case "custom":
      return <CustomForm {...props} />;
    default:
      return <SpecForm {...props} />;
  }
}

/** Wide forms need a wider dialog. */
export const WIDE: RecordType[] = ["prescription", "tooth_chart", "treatment_plan", "lab_results", "refraction", "letter", "radiology_report"];
