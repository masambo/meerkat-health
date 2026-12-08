"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText, formatDay } from "@/lib/format";

export type FieldDef = {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "date" | "select" | "checkbox";
  options: string[];
  required: boolean;
  unit?: string;
};

export function FieldInput({ field, value, onChange }: { field: FieldDef; value: string; onChange: (value: string) => void }) {
  if (field.type === "checkbox")
    return (
      <label className="flex h-9 items-center gap-2 text-[13px]">
        <input type="checkbox" className="size-4 accent-primary" checked={value === "yes"} onChange={(event) => onChange(event.target.checked ? "yes" : "")} />
        {field.label}
      </label>
    );
  const label = `${field.label}${field.unit ? ` (${field.unit})` : ""}${field.required ? "" : ""}`;
  return (
    <Field label={label}>
      {field.type === "textarea" ? (
        <Textarea rows={3} value={value} onChange={(event) => onChange(event.target.value)} required={field.required} />
      ) : field.type === "select" ? (
        <select className={selectClass} value={value} onChange={(event) => onChange(event.target.value)} required={field.required}>
          <option value="">Choose</option>
          {field.options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : (
        <Input
          type={field.type === "date" ? "date" : "text"}
          inputMode={field.type === "number" ? "decimal" : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required={field.required}
        />
      )}
    </Field>
  );
}

export function FieldInputs({ fields, values, onChange }: { fields: FieldDef[]; values: Record<string, string>; onChange: (values: Record<string, string>) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field.key} className={field.type === "textarea" ? "sm:col-span-2" : ""}>
          <FieldInput field={field} value={values[field.key] ?? ""} onChange={(value) => onChange({ ...values, [field.key]: value })} />
        </div>
      ))}
    </div>
  );
}

export function showValue(field: FieldDef, value: string | undefined) {
  if (!value) return "—";
  if (field.type === "checkbox") return value === "yes" ? "Yes" : "—";
  if (field.type === "date") return formatDay(value);
  return `${value}${field.unit ? ` ${field.unit}` : ""}`;
}

/** Shows a record's additional details and lets staff edit them. */
export function CustomFieldsCard({
  token,
  title = "Additional details",
  fields,
  values,
  target,
  readOnly,
}: {
  token: string;
  title?: string;
  fields: FieldDef[];
  values: Record<string, string> | undefined;
  target: { patientId: Id<"patients"> } | { visitId: Id<"visits"> } | { stockItemId: Id<"stockItems"> };
  readOnly?: boolean;
}) {
  const save = useMutation(api.custom.setValues);
  const [editing, setEditing] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  if (!fields.length) return null;
  return (
    <section className="rounded-xl border bg-white">
      <header className="flex items-center justify-between border-b px-4 py-2.5">
        <h2 className="text-sm font-bold">{title}</h2>
        {!readOnly && !editing ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing({ ...(values ?? {}) })}>
            <Pencil /> Edit
          </Button>
        ) : null}
      </header>
      {editing ? (
        <form
          className="grid gap-4 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            const payload = Object.fromEntries(fields.map((field) => [field.key, editing[field.key] ?? ""]));
            void save({ token, ...target, values: payload })
              .then(() => {
                toast.success("Saved");
                setEditing(null);
              })
              .catch((error) => toast.error(errorText(error)))
              .finally(() => setBusy(false));
          }}
        >
          <FieldInputs fields={fields} values={editing} onChange={setEditing} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              Save
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-x-6 gap-y-2 px-4 py-3 text-[13px] sm:grid-cols-3">
          {fields.map((field) => (
            <div key={field.key}>
              <dt className="text-xs text-muted-foreground">{field.label}</dt>
              <dd className="whitespace-pre-wrap">{showValue(field, values?.[field.key])}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
