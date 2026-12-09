"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import {
  Activity,
  ClipboardList,
  Eye,
  FileHeart,
  FileText,
  FlaskConical,
  Pill,
  Printer,
  ScanLine,
  Smile,
  Stethoscope,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { PRINTABLE, RECORD_LABEL, RecordContent, RecordType } from "@/convex/lib/records";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorText, formatWhen } from "@/lib/format";
import { CustomTemplate, RecordForm, Tariff, ToothGrid, WIDE } from "./forms";
import { RecordView } from "./view";
import { useDocumentBrand } from "@/components/documents/paper";

export const TOOL_ICON: Record<RecordType, LucideIcon> = {
  vitals: Activity,
  soap: Stethoscope,
  prescription: Pill,
  sick_note: FileHeart,
  tooth_chart: Smile,
  treatment_plan: Receipt,
  refraction: Eye,
  radiology_report: ScanLine,
  lab_results: FlaskConical,
  physio_session: ClipboardList,
  letter: FileText,
  custom: ClipboardList,
};

export const KIND_TITLE: Record<string, string> = {
  clinic: "Consultation",
  dental: "Dental",
  optometry: "Eye examination",
  radiology: "Imaging",
  pathology: "Laboratory",
  physio: "Physiotherapy",
  specialist: "Consultation",
  hospital: "Consultation",
  pharmacy: "Dispensing",
  other: "Clinical",
};

type Editing = { type: RecordType; replaces?: Id<"clinicalRecords">; initial?: RecordContent; template?: CustomTemplate } | null;

export function ClinicalPanel({
  token,
  visitId,
  patientId,
  tariffs,
  diagnosis,
  visitDate,
}: {
  token: string;
  visitId: Id<"visits">;
  patientId: Id<"patients">;
  tariffs: Tariff[];
  diagnosis?: string;
  visitDate?: string;
}) {
  const data = useQuery(api.records.forVisit, { token, visitId });
  const save = useMutation(api.records.save);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const documentBrand = useDocumentBrand();

  if (!data) return null;
  const chart = data.toothChart?.content.type === "tooth_chart" ? data.toothChart.content : null;

  async function submit(content: RecordContent) {
    if (!editing) return;
    setBusy(true);
    try {
      await save({ token, patientId, visitId, replaces: editing.replaces, content });
      toast.success(editing.replaces ? "Record corrected" : `${content.type === "custom" ? content.title : RECORD_LABEL[content.type]} saved`);
      setEditing(null);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border bg-card" aria-label="Clinical record">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-bold">{data.kind === "other" && data.discipline ? data.discipline : (KIND_TITLE[data.kind] ?? "Clinical")} record</h2>
          <p className="text-xs text-muted-foreground">
            {data.canWrite
              ? "Signed in your name. Saved records cannot be edited, only corrected."
              : "Only the treating provider can add records. You can view and print them."}
          </p>
        </div>
      </header>
      {data.canWrite ? (
        <div className="border-b bg-muted/30 px-4 py-4">
          <p className="mb-2.5 text-xs font-bold text-muted-foreground">Add to the record</p>
          <div className="stagger grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {[
              ...data.tools.map((type) => ({ key: type, label: RECORD_LABEL[type], Icon: TOOL_ICON[type], open: () => setEditing({ type }) })),
              ...data.templates.map((template) => ({
                key: template.id,
                label: template.name,
                Icon: ClipboardList,
                open: () => setEditing({ type: "custom", template }),
              })),
            ].map(({ key, label, Icon, open }) => (
              <button
                key={key}
                type="button"
                onClick={open}
                className="group flex items-center gap-2.5 rounded-2xl border border-white/80 bg-white/75 p-3 text-left text-[13px] font-medium transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-12px_rgb(40_36_20/0.35)] active:scale-[0.98]"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/8 text-primary transition-colors duration-200 group-hover:bg-primary group-hover:text-primary-foreground">
                  <Icon className="size-4 transition-transform duration-300 group-hover:scale-110" />
                </span>
                <span className="leading-4">{label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {data.kind === "dental" ? (
        <div className="border-b px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold">
              Current chart
              {data.toothChart ? (
                <span className="ml-2 font-normal text-muted-foreground">updated {formatWhen(data.toothChart.time)}</span>
              ) : null}
            </h3>
            {data.canWrite ? (
              <Button variant="ghost" size="sm" onClick={() => setEditing({ type: "tooth_chart" })}>
                Update chart
              </Button>
            ) : null}
          </div>
          <ToothGrid teeth={chart?.teeth ?? []} />
        </div>
      ) : null}

      {data.records.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Nothing recorded for this visit yet.</p>
      ) : (
        <ul className="divide-y">
          {data.records.map((record) => {
            const Icon = TOOL_ICON[record.type];
            return (
              <li key={record.id} className="px-4 py-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Icon className="size-4 text-primary" />
                  <span className="text-[13px] font-bold">{record.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {record.author} · {formatWhen(record.time)}
                    {record.amended ? " · corrected" : ""}
                  </span>
                  <span className="ml-auto flex gap-1">
                    {PRINTABLE.includes(record.type) &&
                    (record.content.type !== "custom" ||
                      data.templates.find((template) => template.id === (record.content as { templateId: string }).templateId)?.printable !== false) ? (
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/records/${record.id}`}>
                          <Printer /> Print
                        </Link>
                      </Button>
                    ) : null}
                    {data.canWrite ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setEditing({
                            type: record.type,
                            replaces: record.id,
                            initial: record.content,
                            template:
                              record.content.type === "custom"
                                ? data.templates.find((template) => template.id === (record.content as { templateId: string }).templateId)
                                : undefined,
                          })
                        }
                      >
                        Correct
                      </Button>
                    ) : null}
                  </span>
                </div>
                <RecordView content={record.content} />
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent className={editing && WIDE.includes(editing.type) ? "sm:max-w-3xl" : "sm:max-w-lg"}>
          {editing ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {editing.replaces ? "Correct" : "New"} {(editing.template?.name ?? RECORD_LABEL[editing.type]).toLowerCase()}
                </DialogTitle>
                <DialogDescription>
                  {editing.replaces
                    ? "The original stays in the audit trail. The correction replaces it everywhere else."
                    : "Saved to this visit and the patient's clinical history."}
                </DialogDescription>
              </DialogHeader>
              <RecordForm
                key={`${editing.type}-${editing.template?.id ?? ""}-${editing.replaces ?? "new"}`}
                type={editing.type}
                initial={editing.initial}
                toothChart={chart}
                tariffs={tariffs}
                diagnosis={diagnosis}
                visitDate={visitDate}
                template={editing.template}
                quoteValidDays={documentBrand?.settings.quoteValidDays}
                busy={busy}
                onSubmit={(content) => void submit(content)}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
