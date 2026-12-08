"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { LoadingState } from "@/components/bits";
import { RecordView } from "@/components/clinical/view";
import { QuoteDocument } from "@/components/documents/bodies";
import { DocumentPaper, useDocumentBrand } from "@/components/documents/paper";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/format";
import { useMe } from "@/lib/session";

const PRINT_TITLE: Record<string, string> = {
  prescription: "Prescription",
  sick_note: "Medical certificate",
  treatment_plan: "Quotation",
  refraction: "Spectacle prescription",
  radiology_report: "Imaging report",
  lab_results: "Laboratory report",
  letter: "Letter",
};

function age(dateOfBirth: string) {
  const born = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let years = now.getFullYear() - born.getFullYear();
  if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) years -= 1;
  return years;
}

export default function RecordDocumentPage() {
  const params = useParams<{ id: string }>();
  const recordId = params.id as Id<"clinicalRecords">;
  const { token } = useMe();
  const data = useQuery(api.records.document, token ? { token, recordId } : "skip");
  const brand = useDocumentBrand();

  if (data === undefined || brand === undefined) return <LoadingState label="Preparing the document…" />;
  if (data === null || brand === null) return <p className="text-sm">This record was not found.</p>;

  const date = new Date(data.time).toISOString().slice(0, 10);
  const years = data.patient ? age(data.patient.dateOfBirth) : null;
  const content = data.content;
  const reference = data.id.slice(-8).toUpperCase();
  const patientLines = data.patient
    ? [
        data.patient.idNumber ? `ID ${data.patient.idNumber}` : "",
        `Born ${formatDay(data.patient.dateOfBirth)}${years !== null ? ` (${years} years)` : ""}`,
        data.cover ? `Medical aid ${data.cover}` : "",
        data.patient.address,
      ].filter(Boolean)
    : [];

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={data.patient ? `/patients/${data.patient.id}` : "/patients"}
          className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          {data.patient?.name ?? "Patients"}
        </Link>
        <Button size="sm" onClick={() => window.print()}>
          <Printer />
          Print or save as PDF
        </Button>
      </div>

      {data.superseded ? (
        <p className="no-print mx-auto mb-3 max-w-[820px] rounded-md bg-amber-50 px-4 py-2 text-[13px] text-amber-900">
          This record has been corrected. Print the newer version from the patient&apos;s clinical history.
        </p>
      ) : null}

      {content.type === "treatment_plan" ? (
        <QuoteDocument
          brand={brand}
          watermark={data.superseded ? "SUPERSEDED" : undefined}
          data={{
            reference: `Q-${reference}`,
            date,
            validUntil: content.validUntil,
            patient: { name: data.patient?.name ?? "", lines: patientLines },
            items: content.items.map((item) => ({ ...item, tooth: item.tooth ?? undefined, tariffCode: item.tariffCode ?? undefined })),
            note: content.note ?? undefined,
            provider: data.provider,
          }}
        />
      ) : (
        <DocumentPaper
          brand={brand}
          title={PRINT_TITLE[content.type] ?? data.label}
          number={formatDay(date, "full")}
          watermark={data.superseded ? "SUPERSEDED" : undefined}
          party={data.patient ? { label: "Patient", name: data.patient.name, lines: patientLines } : undefined}
        >
          <section className="py-2 text-[14px] [&_.text-\[13px\]]:text-[14px]">
            {content.type === "sick_note" ? (
              <p className="mb-3">
                I examined <b>{data.patient?.name}</b>
                {data.visitDate ? ` on ${formatDay(data.visitDate)}` : ""}. In my opinion the patient is unfit for duty for the period below.
              </p>
            ) : null}
            {content.type === "prescription" ? <p className="mb-3 text-2xl font-bold leading-none">℞</p> : null}
            <RecordView content={content} full />
          </section>

          <section className="mt-10 grid gap-8 text-[13px] sm:grid-cols-2">
            <div>
              <div className="h-12 border-b border-foreground/60" />
              <p className="mt-1 font-bold">{data.provider.name}</p>
              <p className="text-muted-foreground">
                {[data.provider.qualification, data.provider.providerNumber && `Practice no. ${data.provider.providerNumber}`].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="sm:text-right">
              <div className="h-12" />
              <p className="text-muted-foreground">Date: {formatDay(date)}</p>
              <p className="text-xs text-muted-foreground">Ref {reference}</p>
            </div>
          </section>
        </DocumentPaper>
      )}
    </div>
  );
}
