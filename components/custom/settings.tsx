"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { ALL_TOOLS, RECORD_LABEL, RecordType, TOOLS_BY_KIND } from "@/convex/lib/records";
import { workplaceLabel } from "@/convex/lib/reference";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/format";

const ENTITY_LABEL = { patient: "Patients", visit: "Visits", stock_item: "Stock items" } as const;
type Entity = keyof typeof ENTITY_LABEL;
const TYPE_LABEL = {
  text: "Short text",
  textarea: "Long text",
  number: "Number",
  date: "Date",
  select: "Choice list",
  checkbox: "Yes or no",
} as const;
type FieldType = keyof typeof TYPE_LABEL;

export function CustomiseSettings({
  token,
  practice,
}: {
  token: string;
  practice: { kind: string; discipline: string; tools: string[] | null };
}) {
  return (
    <div className="grid max-w-4xl gap-5">
      <section className="rounded-xl border bg-white p-5">
        <h2 className="text-sm font-bold">Type of practice</h2>
        <p className="mt-1 text-[15px] font-bold">{workplaceLabel(practice.kind, practice.discipline)}</p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          Set when the practice was registered and cannot be changed here. It decides which providers you can add, which codes and screens you
          see, and how the practice works. A practice with more than one discipline registers each one separately. If it was registered wrongly,
          Meerkat support can correct it.
        </p>
      </section>
      <Tools token={token} kind={practice.kind} tools={practice.tools} />
      <CustomFields token={token} />
      <Forms token={token} />
    </div>
  );
}

function Tools({ token, kind, tools }: { token: string; kind: string; tools: string[] | null }) {
  const save = useMutation(api.practice.saveTools);
  const defaults = TOOLS_BY_KIND[kind] ?? TOOLS_BY_KIND.clinic;
  const [chosen, setChosen] = useState<string[]>(tools ?? defaults);
  return (
    <section className="rounded-xl border bg-white p-5">
      <h2 className="text-sm font-bold">Clinical tools on each visit</h2>
      <p className="mt-1 mb-3 text-[13px] text-muted-foreground">Your type of practice starts with its usual tools. Switch on others you use.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {ALL_TOOLS.map((tool) => (
          <label key={tool} className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={chosen.includes(tool)}
              onChange={(event) => setChosen((list) => (event.target.checked ? [...list, tool] : list.filter((item) => item !== tool)))}
            />
            {RECORD_LABEL[tool as RecordType]}
            {defaults.includes(tool as RecordType) ? <span className="text-xs text-muted-foreground">(usual)</span> : null}
          </label>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <Button
          size="sm"
          onClick={() =>
            void save({ token, tools: ALL_TOOLS.filter((tool) => chosen.includes(tool)) })
              .then(() => toast.success("Clinical tools saved"))
              .catch((error) => toast.error(errorText(error)))
          }
        >
          Save tools
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setChosen(defaults)}>
          Back to the usual set
        </Button>
      </div>
    </section>
  );
}

function CustomFields({ token }: { token: string }) {
  const rows = useQuery(api.custom.fields, { token, includeInactive: true });
  const move = useMutation(api.custom.moveField);
  const [entity, setEntity] = useState<Entity>("patient");
  const [editing, setEditing] = useState<Doc<"customFields"> | "new" | null>(null);
  const shown = rows?.filter((row) => row.entity === entity) ?? [];
  return (
    <section className="rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">Your own fields</h2>
          <p className="text-[13px] text-muted-foreground">Add the details your practice needs to record, for example employer, allergies, referral source or frame size.</p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus /> Add a field
        </Button>
      </div>
      <div className="mt-3 flex gap-1.5">
        {(Object.keys(ENTITY_LABEL) as Entity[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setEntity(key)}
            className={`rounded-full border px-3 py-1 text-xs ${entity === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
          >
            {ENTITY_LABEL[key]} ({rows?.filter((row) => row.entity === key).length ?? 0})
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="mt-4 text-[13px] text-muted-foreground">No fields yet for {ENTITY_LABEL[entity].toLowerCase()}.</p>
      ) : (
        <ul className="mt-3 divide-y rounded-lg border">
          {shown.map((row, index) => (
            <li key={row._id} className={`flex items-center gap-3 px-3 py-2 text-[13px] ${row.active ? "" : "opacity-50"}`}>
              <span className="font-bold">{row.label}</span>
              <span className="text-muted-foreground">
                {TYPE_LABEL[row.type]}
                {row.options.length ? `: ${row.options.join(", ")}` : ""}
                {row.required ? " · required" : ""}
                {row.active ? "" : " · switched off"}
              </span>
              <span className="ml-auto flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={index === 0} onClick={() => void move({ token, fieldId: row._id, direction: "up" })}>
                  <ArrowUp />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Move down"
                  disabled={index === shown.length - 1}
                  onClick={() => void move({ token, fieldId: row._id, direction: "down" })}
                >
                  <ArrowDown />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(row)}>
                  Edit
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <FieldDialog token={token} entity={entity} editing={editing} onClose={() => setEditing(null)} />
    </section>
  );
}

function FieldDialog({ token, entity, editing, onClose }: { token: string; entity: Entity; editing: Doc<"customFields"> | "new" | null; onClose: () => void }) {
  const save = useMutation(api.custom.saveField);
  const current = editing && editing !== "new" ? editing : null;
  const [type, setType] = useState<FieldType>(current?.type ?? "text");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await save({
        token,
        fieldId: current?._id,
        entity: current?.entity ?? entity,
        label: String(data.get("label") ?? ""),
        type,
        options: String(data.get("options") ?? "").split(/[,\n]/),
        required: data.get("required") === "on",
        active: data.get("active") === "on",
      });
      toast.success("Field saved");
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }
  return (
    <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form key={current?._id ?? `new-${entity}`} onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{current ? `Edit ${current.label}` : `New field on ${ENTITY_LABEL[entity].toLowerCase()}`}</DialogTitle>
            <DialogDescription>Switching a field off hides it without losing what was recorded.</DialogDescription>
          </DialogHeader>
          <Field label="Name">
            <Input name="label" defaultValue={current?.label} required placeholder="Employer" />
          </Field>
          <Field label="Kind of answer">
            <select className={selectClass} value={type} onChange={(event) => setType(event.target.value as FieldType)}>
              {(Object.keys(TYPE_LABEL) as FieldType[]).map((key) => (
                <option key={key} value={key}>
                  {TYPE_LABEL[key]}
                </option>
              ))}
            </select>
          </Field>
          {type === "select" ? (
            <Field label="Options" hint="Separate them with commas.">
              <Input name="options" defaultValue={current?.options.join(", ")} placeholder="Walk-in, Referral, Website" required />
            </Field>
          ) : null}
          <div className="grid gap-2 text-[13px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="required" className="size-4 accent-primary" defaultChecked={current?.required ?? false} />
              Required
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="active" className="size-4 accent-primary" defaultChecked={current?.active ?? true} />
              In use
            </label>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save field</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type DraftField = { key?: string; label: string; type: FieldType; options: string; required: boolean; unit: string };

function Forms({ token }: { token: string }) {
  const templates = useQuery(api.custom.templates, { token, includeInactive: true });
  const [editing, setEditing] = useState<Doc<"clinicalTemplates"> | "new" | null>(null);
  return (
    <section className="rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">Your own clinical forms</h2>
          <p className="text-[13px] text-muted-foreground">
            Build the forms your discipline uses, for example a chiropractic assessment, a counselling session or a wound check. They appear on every visit.
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus /> New form
        </Button>
      </div>
      {templates?.length ? (
        <ul className="mt-3 divide-y rounded-lg border">
          {templates.map((template) => (
            <li key={template._id} className={`flex items-center gap-3 px-3 py-2 text-[13px] ${template.active ? "" : "opacity-50"}`}>
              <span className="font-bold">{template.name}</span>
              <span className="text-muted-foreground">
                {template.fields.length} fields{template.printable ? " · printable" : ""}
                {template.active ? "" : " · switched off"}
              </span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEditing(template)}>
                Edit
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[13px] text-muted-foreground">No forms yet.</p>
      )}
      <FormBuilder token={token} editing={editing} onClose={() => setEditing(null)} />
    </section>
  );
}

function FormBuilder({ token, editing, onClose }: { token: string; editing: Doc<"clinicalTemplates"> | "new" | null; onClose: () => void }) {
  return (
    <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-3xl">
        {editing ? <Builder key={editing === "new" ? "new" : editing._id} token={token} template={editing === "new" ? null : editing} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Builder({ token, template, onClose }: { token: string; template: Doc<"clinicalTemplates"> | null; onClose: () => void }) {
  const save = useMutation(api.custom.saveTemplate);
  const [name, setName] = useState(template?.name ?? "");
  const [printable, setPrintable] = useState(template?.printable ?? true);
  const [active, setActive] = useState(template?.active ?? true);
  const [fields, setFields] = useState<DraftField[]>(
    template?.fields.map((field) => ({ ...field, options: field.options.join(", "), unit: field.unit ?? "" })) ?? [
      { label: "", type: "text", options: "", required: false, unit: "" },
    ],
  );
  const update = (index: number, patch: Partial<DraftField>) => setFields((rows) => rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const swap = (index: number, to: number) =>
    setFields((rows) => {
      const next = [...rows];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await save({
        token,
        templateId: template?._id,
        name,
        printable,
        active,
        fields: fields.map((field) => ({
          key: field.key,
          label: field.label,
          type: field.type,
          options: field.options.split(","),
          required: field.required,
          unit: field.unit || undefined,
        })),
      });
      toast.success("Form saved");
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{template ? `Edit ${template.name}` : "New clinical form"}</DialogTitle>
        <DialogDescription>Records already saved keep the questions and answers they had.</DialogDescription>
      </DialogHeader>
      <Field label="Form name">
        <Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Chiropractic assessment" />
      </Field>
      <div className="grid gap-2">
        <div className="grid grid-cols-[1fr_9rem_1fr_5rem_4.5rem_5.5rem] gap-2 text-xs text-muted-foreground">
          <span>Question or measurement</span>
          <span>Answer</span>
          <span>Options (choice list)</span>
          <span>Unit</span>
          <span>Required</span>
          <span />
        </div>
        {fields.map((field, index) => (
          <div key={index} className="grid grid-cols-[1fr_9rem_1fr_5rem_4.5rem_5.5rem] items-center gap-2">
            <Input aria-label="Question" value={field.label} onChange={(event) => update(index, { label: event.target.value })} required />
            <select aria-label="Answer type" className={selectClass} value={field.type} onChange={(event) => update(index, { type: event.target.value as FieldType })}>
              {(Object.keys(TYPE_LABEL) as FieldType[]).map((key) => (
                <option key={key} value={key}>
                  {TYPE_LABEL[key]}
                </option>
              ))}
            </select>
            <Input
              aria-label="Options"
              value={field.options}
              disabled={field.type !== "select"}
              placeholder={field.type === "select" ? "Left, Right, Both" : ""}
              onChange={(event) => update(index, { options: event.target.value })}
            />
            <Input aria-label="Unit" value={field.unit} placeholder="°" onChange={(event) => update(index, { unit: event.target.value })} />
            <input type="checkbox" aria-label="Required" className="size-4 justify-self-center accent-primary" checked={field.required} onChange={(event) => update(index, { required: event.target.checked })} />
            <span className="flex">
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Up" disabled={index === 0} onClick={() => swap(index, index - 1)}>
                <ArrowUp />
              </Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove" disabled={fields.length === 1} onClick={() => setFields((rows) => rows.filter((_, at) => at !== index))}>
                <Trash2 />
              </Button>
            </span>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setFields((rows) => [...rows, { label: "", type: "text", options: "", required: false, unit: "" }])}>
          <Plus /> Add a question
        </Button>
      </div>
      <div className="flex gap-5 text-[13px]">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={printable} onChange={(event) => setPrintable(event.target.checked)} />
          Can be printed for the patient
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={active} onChange={(event) => setActive(event.target.checked)} />
          In use
        </label>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Save form</Button>
      </div>
    </form>
  );
}
