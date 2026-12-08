"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import {
  Empty,
  LoadingState,
  PageHeader,
  StatCard,
  StatusPill,
  selectClass,
} from "@/components/bits";
import { RemittanceImport } from "@/components/remittance-import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, formatWhen, label, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function PaymentsPage() {
  const { token } = useMe();
  const data = useQuery(api.payments.list, token ? { token } : "skip");
  const claims = useQuery(api.claims.list, token ? { token } : "skip");
  const remittances = useQuery(api.remittances.list, token ? { token } : "skip");
  const match = useMutation(api.payments.match);
  const allocate = useMutation(api.remittances.allocate);
  const close = useMutation(api.remittances.close);
  const [claimFor, setClaimFor] = useState<Record<string, string>>({});
  const [matching, setMatching] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [viewing, setViewing] = useState<Id<"remittances"> | null>(null);
  const [allocation, setAllocation] = useState<Record<string, string>>({});
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const lines = useQuery(
    api.remittances.lines,
    token && viewing ? { token, remittanceId: viewing } : "skip",
  );

  if (!data || !token) return <LoadingState label="Loading payments…" />;

  const exceptions = remittances?.exceptions ?? [];
  const viewed = remittances?.remittances.find((item) => item.id === viewing);

  async function resolve(lineId: Id<"remittanceLines">, action: "allocate" | "close") {
    if (!token) return;
    const value = allocation[lineId]?.trim() ?? "";
    if (!value) {
      toast.error(action === "allocate" ? "Enter the claim reference." : "Enter a note.");
      return;
    }
    setBusyLine(lineId);
    try {
      if (action === "allocate") {
        await allocate({ token, lineId, claimReference: value });
        toast.success("Payment posted to the claim");
      } else {
        await close({ token, lineId, note: value });
        toast.success("Line closed");
      }
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusyLine(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Money in"
        title="Payments"
        description="Import administrator remittances, deal with the lines that need a person, and see what is still outstanding."
        action={
          <Button size="sm" onClick={() => setImportOpen(true)}>
            <FileUp />
            Import remittance
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {data.ageing.map((bucket) => (
          <StatCard
            key={bucket.bucket}
            title={`Claims ${bucket.bucket} old`}
            value={nad(bucket.total)}
            hint={`${bucket.count} claim${bucket.count === 1 ? "" : "s"} awaiting payment`}
          />
        ))}
        <StatCard
          title="Remittance exceptions"
          value={String(exceptions.length)}
          tone={exceptions.length ? "warn" : "good"}
          hint={exceptions.length ? "Lines waiting for a person" : "Every line is accounted for"}
        />
      </div>

      {exceptions.length ? (
        <section className="mt-6 overflow-hidden rounded-lg border border-amber-200 bg-white">
          <div className="border-b border-amber-100 bg-amber-50/60 px-4 py-3">
            <h2 className="text-[15px] font-bold">Needs a person</h2>
            <p className="text-[13px] text-muted-foreground">
              Post each line to the right claim, or close it with a note (for example, when the administrator paid
              nothing and you recorded the rejection on the claim).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-4">Remittance</th>
                  <th className="px-3">From the file</th>
                  <th className="px-3 text-right">Amount</th>
                  <th className="px-3">Why it stopped</th>
                  <th className="px-4">Resolve</th>
                </tr>
              </thead>
              <tbody>
                {exceptions.map((line) => (
                  <tr key={line.id} className="border-b border-border align-top">
                    <td className="px-4">
                      <span className="font-bold">{line.remittance}</span>
                      <span className="block text-xs text-muted-foreground">Line {line.row}</span>
                    </td>
                    <td className="px-3 text-[13px]">
                      {line.claimReference || "No claim reference"}
                      <span className="block text-xs text-muted-foreground">
                        {[line.memberNumber, line.serviceDate && formatDay(line.serviceDate, "short")].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="px-3 text-right font-bold">{nad(line.amount)}</td>
                    <td className="max-w-[260px] px-3 text-[13px] text-amber-900">{line.reason}</td>
                    <td className="px-4">
                      <div className="flex flex-wrap gap-2">
                        <Input
                          className="h-8 w-40"
                          aria-label={`Claim reference or note for line ${line.row}`}
                          placeholder={line.amount > 0 ? "CLM-…" : "Note"}
                          defaultValue={line.suggestedClaim}
                          onChange={(event) =>
                            setAllocation((current) => ({ ...current, [line.id]: event.target.value }))
                          }
                          onFocus={(event) =>
                            setAllocation((current) =>
                              current[line.id] === undefined ? { ...current, [line.id]: event.target.value } : current,
                            )
                          }
                        />
                        {line.amount > 0 ? (
                          <Button size="sm" disabled={busyLine !== null} onClick={() => void resolve(line.id, "allocate")}>
                            Post
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyLine !== null}
                          onClick={() => void resolve(line.id, "close")}
                        >
                          Close
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <h2 className="mt-6 mb-3 font-bold">Remittances</h2>
      {!remittances ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : remittances.remittances.length === 0 ? (
        <Empty
          title="No remittances imported yet"
          detail="Import the administrator's remittance or payrun file when it arrives. Matched lines are posted to their claims automatically."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4">Reference</th>
                <th className="px-3">Paid on</th>
                <th className="px-3 text-right">Lines</th>
                <th className="px-3 text-right">Auto-matched</th>
                <th className="px-3 text-right">Exceptions</th>
                <th className="px-3 text-right">Total</th>
                <th className="px-4" />
              </tr>
            </thead>
            <tbody>
              {remittances.remittances.map((item) => (
                <tr key={item.id} className="border-b border-border last:border-0">
                  <td className="px-4">
                    <span className="font-bold">{item.reference}</span>
                    <span className="block text-xs text-muted-foreground">
                      {item.fund ? `${item.fund} · ` : ""}imported {formatWhen(item.importedAt)}
                    </span>
                  </td>
                  <td className="px-3 whitespace-nowrap">{formatDay(item.date, "short")}</td>
                  <td className="px-3 text-right">{item.lineCount}</td>
                  <td className="px-3 text-right">
                    {item.lineCount ? Math.round((item.matchedCount / item.lineCount) * 100) : 0}%
                  </td>
                  <td className={`px-3 text-right ${item.exceptionCount ? "font-bold text-amber-800" : ""}`}>
                    {item.exceptionCount}
                  </td>
                  <td className="px-3 text-right">{nad(item.lineTotal)}</td>
                  <td className="px-4 text-right">
                    <Button variant="outline" size="sm" onClick={() => setViewing(item.id)}>
                      Lines
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RemittanceImport token={token} open={importOpen} onOpenChange={setImportOpen} />

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{viewed?.reference}</DialogTitle>
            <DialogDescription>
              {viewed
                ? `${viewed.lineCount} lines · ${nad(viewed.lineTotal)}${viewed.controlTotal !== null ? ` · agrees with the remittance total` : ""}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {lines === undefined ? (
            <p className="text-sm text-muted-foreground">Loading lines…</p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-2 font-normal">#</th>
                  <th className="py-2 pr-2 font-normal">From the file</th>
                  <th className="py-2 pr-2 text-right font-normal">Amount</th>
                  <th className="py-2 pr-2 font-normal">Result</th>
                  <th className="py-2 font-normal">Claim</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.id} className="border-b border-border/70 align-top">
                    <td className="py-2 pr-2 text-muted-foreground">{line.row}</td>
                    <td className="py-2 pr-2">
                      {line.claimReference || line.memberNumber}
                      {line.adjustment ? <span className="block text-xs text-muted-foreground">{line.adjustment}</span> : null}
                    </td>
                    <td className="py-2 pr-2 text-right">{nad(line.amount)}</td>
                    <td className="py-2 pr-2">
                      <StatusPill status={line.status} />
                      <span className="block text-xs text-muted-foreground">{line.matchedBy ? `by ${line.matchedBy}` : line.reason}</span>
                    </td>
                    <td className="py-2">
                      {line.claimId ? (
                        <Link href={`/claims/${line.claimId}`} className="font-bold text-primary">
                          {line.claim}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DialogContent>
      </Dialog>

      <h2 className="mt-6 mb-3 font-bold">Open claims by age</h2>
      <div className="grid">
        {data.open.length === 0 ? (
          <Empty
            title="All caught up"
            detail="No submitted claims have an outstanding balance."
          />
        ) : null}
        {data.open.map((claim) => (
          <Link
            key={claim.id}
            href={`/claims/${claim.id}`}
            className="flex flex-wrap items-center justify-between gap-2 row-item bg-white px-4 py-3 text-sm"
          >
            <span>
              <span className="font-bold">{claim.reference}</span> ·{" "}
              {claim.patientName}
            </span>
            <span>
              {claim.age} days · {nad(claim.outstanding)}
            </span>
          </Link>
        ))}
      </div>
      <h2 className="mt-6 mb-3 font-bold">Payments received</h2>
      <div className="overflow-x-auto rounded-lg bg-white border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Patient</th>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Claim</th>
            </tr>
          </thead>
          <tbody>
            {data.payments.map((payment) => (
              <tr key={payment.id} className="border-t border-primary/10">
                <td className="px-4 py-3 whitespace-nowrap">{formatDay(payment.date, "short")}</td>
                <td className="px-4 py-3">{payment.patientName}</td>
                <td className="px-4 py-3">
                  {label(payment.source)}
                  {payment.payrunReference
                    ? ` · ${payment.payrunReference}`
                    : ""}
                </td>
                <td className="px-4 py-3">{nad(payment.amount)}</td>
                <td className="px-4 py-3">
                  {payment.claimId ? (
                    <Link
                      href={`/claims/${payment.claimId}`}
                      className="font-bold text-primary"
                    >
                      {payment.claimReference}
                    </Link>
                  ) : (
                    <div className="flex gap-2">
                      <select
                        className={selectClass}
                        value={claimFor[payment.id] ?? ""}
                        onChange={(event) =>
                          setClaimFor((current) => ({
                            ...current,
                            [payment.id]: event.target.value,
                          }))
                        }
                      >
                        <option value="">Match to claim</option>
                        {(claims ?? []).map((claim) => (
                          <option key={claim.id} value={claim.id}>
                            {claim.reference}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        disabled={
                          !claimFor[payment.id] || !token || matching !== null
                        }
                        onClick={() => {
                          if (!token || !claimFor[payment.id]) return;
                          setMatching(payment.id);
                          void match({
                            token,
                            paymentId: payment.id,
                            claimId: claimFor[payment.id] as Id<"claims">,
                          })
                            .then(() => toast.success("Payment matched"))
                            .catch((error) => toast.error(errorText(error)))
                            .finally(() => setMatching(null));
                        }}
                      >
                        {matching === payment.id ? "Matching…" : "Match"}
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
