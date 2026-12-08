import { RecordContent } from "@/convex/lib/records";
import { formatDay, nad } from "@/lib/format";

export const CONDITIONS: Record<string, { label: string; color: string }> = {
  caries: { label: "Caries", color: "#dc2626" },
  filled: { label: "Filled", color: "#2563eb" },
  crown: { label: "Crown", color: "#ca8a04" },
  root_canal: { label: "Root canal", color: "#7c3aed" },
  missing: { label: "Missing", color: "#64748b" },
  extract: { label: "To extract", color: "#ea580c" },
  implant: { label: "Implant", color: "#0d9488" },
  bridge: { label: "Bridge", color: "#a16207" },
  fracture: { label: "Fractured", color: "#be123c" },
  watch: { label: "Watch", color: "#0891b2" },
};

export function bmi(weightKg?: number, heightCm?: number) {
  if (!weightKg || !heightCm) return null;
  return weightKg / (heightCm / 100) ** 2;
}

export function flag(value: string, low?: number, high?: number) {
  const number = Number(value.replace(",", "."));
  if (!Number.isFinite(number)) return "";
  if (low !== undefined && number < low) return "L";
  if (high !== undefined && number > high) return "H";
  return "";
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
  children ? (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap">{children}</dd>
    </div>
  ) : null;

/** Read-only rendering of a clinical record. Used on screen and on printouts. */
export function RecordView({ content, full = false }: { content: RecordContent; full?: boolean }) {
  switch (content.type) {
    case "vitals": {
      const index = bmi(content.weightKg, content.heightCm);
      const items: [string, string | null][] = [
        ["Blood pressure", content.systolic && content.diastolic ? `${content.systolic}/${content.diastolic} mmHg` : null],
        ["Pulse", content.pulse ? `${content.pulse} /min` : null],
        ["Temperature", content.temperature ? `${content.temperature} °C` : null],
        ["Respiratory rate", content.respiratoryRate ? `${content.respiratoryRate} /min` : null],
        ["SpO₂", content.spo2 ? `${content.spo2}%` : null],
        ["Weight", content.weightKg ? `${content.weightKg} kg` : null],
        ["Height", content.heightCm ? `${content.heightCm} cm` : null],
        ["BMI", index ? index.toFixed(1) : null],
        ["Glucose", content.glucose ? `${content.glucose} mmol/L` : null],
      ];
      const high = (content.systolic ?? 0) >= 140 || (content.diastolic ?? 0) >= 90;
      return (
        <div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-4">
            {items
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={`font-bold tabular-nums ${label === "Blood pressure" && high ? "text-red-700" : ""}`}>{value}</dd>
                </div>
              ))}
          </dl>
          {content.note ? <p className="mt-2 text-[13px]">{content.note}</p> : null}
        </div>
      );
    }
    case "soap":
      return (
        <dl className="grid gap-2 text-[13px] sm:grid-cols-2">
          <Row label="Subjective">{content.subjective}</Row>
          <Row label="Objective">{content.objective}</Row>
          <Row label="Assessment">{content.assessment}</Row>
          <Row label="Plan">{content.plan}</Row>
        </dl>
      );
    case "prescription":
      return (
        <div className="text-[13px]">
          <ol className="space-y-2">
            {content.items.map((item, index) => (
              <li key={index} className="flex gap-3">
                <span className="text-muted-foreground tabular-nums">{index + 1}.</span>
                <span>
                  <span className="font-bold">
                    {item.medicine}
                    {item.strength ? ` ${item.strength}` : ""}
                  </span>
                  <span className="block">
                    {item.dose}, {item.frequency}, for {item.duration}
                    {item.quantity ? ` · Qty ${item.quantity}` : ""}
                    {item.repeats ? ` · Repeat ×${item.repeats}` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          {content.note ? <p className="mt-2 text-muted-foreground">{content.note}</p> : null}
        </div>
      );
    case "sick_note":
      return (
        <div className="text-[13px]">
          <p>
            Unfit for work or school from <b>{formatDay(content.from)}</b> to <b>{formatDay(content.to)}</b> inclusive.
          </p>
          {content.showDiagnosis && content.diagnosis ? <p className="mt-1">Diagnosis: {content.diagnosis}</p> : null}
          {content.comment ? <p className="mt-1 text-muted-foreground">{content.comment}</p> : null}
        </div>
      );
    case "tooth_chart":
      return (
        <ul className="flex flex-wrap gap-1.5 text-xs">
          {content.teeth.length === 0 ? <li className="text-muted-foreground">No findings charted.</li> : null}
          {[...content.teeth]
            .sort((a, b) => a.tooth - b.tooth)
            .map((tooth) => (
              <li
                key={tooth.tooth}
                className="rounded border px-1.5 py-0.5"
                style={{ borderColor: CONDITIONS[tooth.condition]?.color, color: CONDITIONS[tooth.condition]?.color }}
              >
                <b>{tooth.tooth}</b> {CONDITIONS[tooth.condition]?.label ?? tooth.condition}
                {tooth.surfaces ? ` (${tooth.surfaces})` : ""}
              </li>
            ))}
        </ul>
      );
    case "treatment_plan": {
      const total = content.items.reduce((sum, item) => sum + item.fee, 0);
      return (
        <div className="text-[13px]">
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="w-14 py-1 pr-2 font-normal">Tooth</th>
                <th className="py-1 pr-2 font-normal">Treatment</th>
                <th className="py-1 text-right font-normal">Fee</th>
              </tr>
            </thead>
            <tbody>
              {content.items.map((item, index) => (
                <tr key={index} className="border-b border-border/60">
                  <td className="py-1.5 pr-2 text-muted-foreground">{item.tooth ?? "—"}</td>
                  <td className="py-1.5 pr-2">
                    {item.tariffCode ? <b>{item.tariffCode} </b> : null}
                    {item.description}
                    {item.done ? <span className="ml-1 text-emerald-700">· done</span> : null}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{nad(item.fee)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} className="pt-2 text-right text-muted-foreground">
                  Estimated total
                </td>
                <td className="pt-2 text-right font-bold tabular-nums">{nad(total)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-1 text-xs text-muted-foreground">Quote valid until {formatDay(content.validUntil)}.</p>
          {content.note ? <p className="mt-1">{content.note}</p> : null}
        </div>
      );
    }
    case "refraction": {
      const eyes: ["right" | "left", string][] = [
        ["right", "Right (OD)"],
        ["left", "Left (OS)"],
      ];
      return (
        <div className="text-[13px]">
          <table className="w-full max-w-lg text-left tabular-nums">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="py-1 pr-3 font-normal" />
                <th className="py-1 pr-3 font-normal">Sph</th>
                <th className="py-1 pr-3 font-normal">Cyl</th>
                <th className="py-1 pr-3 font-normal">Axis</th>
                <th className="py-1 pr-3 font-normal">Add</th>
                <th className="py-1 font-normal">VA</th>
              </tr>
            </thead>
            <tbody>
              {eyes.map(([side, label]) => (
                <tr key={side}>
                  <td className="py-1 pr-3 font-bold">{label}</td>
                  <td className="py-1 pr-3">{content[side].sph || "—"}</td>
                  <td className="py-1 pr-3">{content[side].cyl || "—"}</td>
                  <td className="py-1 pr-3">{content[side].axis || "—"}</td>
                  <td className="py-1 pr-3">{content[side].add || "—"}</td>
                  <td className="py-1">{content[side].va || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-muted-foreground">
            {[
              content.pd && `PD ${content.pd}`,
              (content.iopRight || content.iopLeft) && `IOP R ${content.iopRight || "—"} / L ${content.iopLeft || "—"} mmHg`,
              content.lens,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {content.note ? <p className="mt-1">{content.note}</p> : null}
        </div>
      );
    }
    case "radiology_report":
      return (
        <dl className="grid gap-2 text-[13px]">
          <Row label="Study">{content.study}</Row>
          <Row label="Clinical history">{content.clinicalHistory}</Row>
          <Row label="Technique">{content.technique}</Row>
          <Row label="Findings">{content.findings}</Row>
          <div>
            <dt className="text-xs text-muted-foreground">Impression</dt>
            <dd className="mt-0.5 font-bold whitespace-pre-wrap">{content.impression}</dd>
          </div>
        </dl>
      );
    case "lab_results":
      return (
        <div className="text-[13px]">
          <p className="font-bold">{content.test}</p>
          <table className="mt-1 w-full max-w-xl text-left tabular-nums">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="py-1 pr-3 font-normal">Test</th>
                <th className="py-1 pr-3 font-normal">Result</th>
                <th className="py-1 pr-3 font-normal">Unit</th>
                <th className="py-1 font-normal">Reference</th>
              </tr>
            </thead>
            <tbody>
              {content.rows.map((row, index) => {
                const mark = flag(row.value, row.low, row.high);
                return (
                  <tr key={index} className="border-t border-border/60">
                    <td className="py-1 pr-3">{row.analyte}</td>
                    <td className={`py-1 pr-3 font-bold ${mark ? "text-red-700" : ""}`}>
                      {row.value} {mark}
                    </td>
                    <td className="py-1 pr-3">{row.unit}</td>
                    <td className="py-1 text-muted-foreground">
                      {row.low !== undefined || row.high !== undefined ? `${row.low ?? ""}–${row.high ?? ""}` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {content.comment ? <p className="mt-2">{content.comment}</p> : null}
        </div>
      );
    case "physio_session":
      return (
        <dl className="grid gap-2 text-[13px] sm:grid-cols-2">
          <Row label="Treatment">{content.treatment}</Row>
          <Row label="Pain (0–10)">
            {content.painBefore !== undefined || content.painAfter !== undefined
              ? `${content.painBefore ?? "—"} before → ${content.painAfter ?? "—"} after`
              : ""}
          </Row>
          <Row label="Range of motion">{content.rangeOfMotion}</Row>
          <Row label="Home exercises">{content.homeExercises}</Row>
        </dl>
      );
    case "letter":
      return (
        <div className="text-[13px]">
          <p className="text-muted-foreground">
            To {content.to}
            {content.regarding ? ` · Re: ${content.regarding}` : ""}
          </p>
          <p className={`mt-1 whitespace-pre-wrap ${full ? "leading-6" : "line-clamp-4"}`}>{content.body}</p>
        </div>
      );
    case "custom":
      return (
        <dl className={`grid gap-x-6 gap-y-1 text-[13px] ${full ? "" : "sm:grid-cols-2"}`}>
          {content.values
            .filter((row) => row.value && row.value !== "No")
            .map((row) => (
              <Row key={row.label} label={row.label}>
                {row.value}
                {row.unit ? ` ${row.unit}` : ""}
              </Row>
            ))}
        </dl>
      );
  }
}
