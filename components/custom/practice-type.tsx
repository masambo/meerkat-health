"use client";

import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { WORKPLACE_OPTIONS, workplaceKind } from "@/convex/lib/reference";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/format";

/** Platform support only: corrects a practice registered as the wrong type. */
export function CorrectPracticeType({
  token,
  practice,
}: {
  token: string;
  practice: { id: Id<"practices">; name: string; kind?: string; discipline?: string };
}) {
  const setKind = useMutation(api.practice.setKind);
  const [open, setOpen] = useState(false);
  const [kind, setKindValue] = useState(practice.kind ?? "clinic");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await setKind({
        token,
        practiceId: practice.id,
        kind: workplaceKind(kind),
        discipline: kind === "other" ? String(data.get("discipline") ?? "") : undefined,
        reason: String(data.get("reason") ?? ""),
      });
      toast.success("Type of practice corrected");
      setOpen(false);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Correct type
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Correct the type of {practice.name}</DialogTitle>
              <DialogDescription>
                Only for a practice registered as the wrong type. Its clinical tools go back to the usual set and the change is written to the audit
                trail.
              </DialogDescription>
            </DialogHeader>
            <Field label="Type of practice">
              <select className={selectClass} value={kind} onChange={(event) => setKindValue(event.target.value)}>
                {WORKPLACE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            {kind === "other" ? (
              <Field label="Discipline">
                <Input name="discipline" defaultValue={practice.discipline} required minLength={3} />
              </Field>
            ) : null}
            <Field label="Reason">
              <Input name="reason" required minLength={5} placeholder="Registered as a clinic in error, confirmed by phone" />
            </Field>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Correct type</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
