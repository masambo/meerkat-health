"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Field, PageHeader, selectClass } from "@/components/bits";
import { CodeReleases } from "@/components/code-releases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function RulesPage() {
  const { token, me } = useMe();
  const data = useQuery(api.codes.list, token ? { token } : "skip");
  const updateRule = useMutation(api.codes.updateRule);
  const addCode = useMutation(api.codes.addCode);
  const setCodeActive = useMutation(api.codes.setCodeActive);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div>
      <PageHeader
        eyebrow="Rules engine"
        title="Claim checks"
        description="The checks every claim runs before submission, and the code releases they check against. Each edit keeps a new version."
      />
      {!data ? (
        <p className="text-sm">Loading rules…</p>
      ) : (
        <div className="grid gap-6">
          {token ? <CodeReleases token={token} canEdit={data.canEdit} /> : null}
          <section className="grid gap-3">
            {data.rules.map((rule) => (
              <article
                key={rule._id}
                className="rounded-xl bg-white p-4 border border-border"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{rule.name}</p>
                  <p className="text-xs text-muted-foreground">
                    v{rule.version} · {rule.severity} ·{" "}
                    {rule.active ? "active" : "off"}
                  </p>
                </div>
                {editing === rule._id && data.canEdit ? (
                  <form
                    className="mt-3 grid gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!token) return;
                      const formElement = event.currentTarget;
                      const form = new FormData(formElement);
                      void updateRule({
                        token,
                        ruleId: rule._id,
                        message: String(form.get("message") ?? ""),
                        active: form.get("active") === "on",
                      })
                        .then(() => {
                          setEditing(null);
                          toast.success("Rule updated");
                        })
                        .catch((error) => toast.error(errorText(error)));
                    }}
                  >
                    <Textarea name="message" defaultValue={rule.message} />
                    <label className="text-sm">
                      <input
                        name="active"
                        type="checkbox"
                        defaultChecked={rule.active}
                      />{" "}
                      Active
                    </label>
                    <Button type="submit" className="h-9 w-fit">
                      Save version {rule.version + 1}
                    </Button>
                  </form>
                ) : (
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {rule.message}
                  </p>
                )}
                {data.canEdit && editing !== rule._id ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setEditing(rule._id)}
                  >
                    Edit
                  </Button>
                ) : null}
              </article>
            ))}
          </section>
          <section>
            <h2 className="mb-3 font-bold">Tariff codes</h2>
            <div className="overflow-x-auto rounded-xl bg-white border border-border">
              <table className="w-full text-left text-sm">
                <tbody>
                  {data.tariffs.map((code) => (
                    <tr key={code._id} className="border-t border-primary/10">
                      <td className="px-4 py-2 font-bold">{code.code}</td>
                      <td className="px-4 py-2">{code.description}</td>
                      <td className="px-4 py-2">
                        {code.benchmarkCents ? nad(code.benchmarkCents) : ""}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {data.canEdit && token ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void setCodeActive({
                                token,
                                codeId: code._id,
                                active: !code.active,
                              })
                            }
                          >
                            {code.active ? "Retire" : "Activate"}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {code.active ? "Active" : "Retired"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h2 className="mb-3 font-bold">ICD-10 codes</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {data.diagnoses.map((code) => (
                <p
                  key={code._id}
                  className="rounded-lg bg-white px-3 py-2 text-sm border border-border"
                >
                  <span className="font-bold">{code.code}</span>{" "}
                  {code.description}
                </p>
              ))}
            </div>
          </section>
          {data.canEdit && token ? (
            <form
              className="grid max-w-xl gap-3 rounded-xl bg-white p-4 border border-border"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                const formElement = event.currentTarget;
                const form = new FormData(formElement);
                const benchmark = String(form.get("benchmark") ?? "");
                void addCode({
                  token,
                  type: String(form.get("type")) as "tariff" | "icd10",
                  code: String(form.get("code") ?? ""),
                  description: String(form.get("description") ?? ""),
                  qualification:
                    String(form.get("qualification") ?? "") || undefined,
                  benchmarkCents: benchmark
                    ? Math.round(Number(benchmark) * 100)
                    : undefined,
                  validFrom: localToday(),
                })
                  .then(() => {
                    toast.success("Code added");
                    formElement.reset();
                  })
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              <h2 className="font-bold">Add a reference code</h2>
              <Field label="Type">
                <select
                  name="type"
                  className={selectClass}
                  defaultValue="tariff"
                >
                  <option value="tariff">Tariff</option>
                  <option value="icd10">ICD-10</option>
                </select>
              </Field>
              <Field label="Code">
                <Input name="code" required className="h-9" />
              </Field>
              <Field label="Description">
                <Input name="description" required className="h-9" />
              </Field>
              <Field
                label="Qualification"
                hint="Leave blank if any provider may use it."
              >
                <Input
                  name="qualification"
                  className="h-9"
                  placeholder="General practitioner"
                />
              </Field>
              <Field label="Benchmark in N$" hint="Advisory only.">
                <Input name="benchmark" className="h-9" />
              </Field>
              <Button type="submit" className="h-9 w-fit">
                Add code
              </Button>
              <p className="text-xs text-muted-foreground">
                Signed in as {me?.user.email}.
              </p>
            </form>
          ) : null}
        </div>
      )}
    </div>
  );
}
