"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, PageHeader, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { DiaryHours } from "@/components/diary-hours";
import { TaxSettings } from "@/components/tax-settings";
import {
  FUNDS,
  QUALIFICATIONS,
  QUALIFICATIONS_BY_KIND,
  workplaceLabel,
} from "@/convex/lib/reference";
import { CustomiseSettings } from "@/components/custom/settings";
import { LookAndFeel } from "@/components/branding/look";
import { DocumentDesigner } from "@/components/branding/documents";
import { useDocumentBrand } from "@/components/documents/paper";
import { errorText, nad, parseNad, ROLE_LABEL } from "@/lib/format";
import { useMe } from "@/lib/session";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SETTINGS_SECTIONS, SettingsSection } from "./sections";

export function PracticeSettings({ section }: { section: SettingsSection }) {
  const { token, me } = useMe();
  const doctors = useQuery(api.practice.doctors, token ? { token } : "skip");
  const prices = useQuery(api.practice.prices, token ? { token } : "skip");
  const team = useQuery(api.practice.team, token ? { token } : "skip");
  const update = useMutation(api.practice.update);
  const saveDoctor = useMutation(api.practice.saveDoctor);
  const savePrice = useMutation(api.practice.savePrice);
  const loadBenchmarks = useMutation(api.practice.useBenchmarks);
  const saveStaff = useMutation(api.practice.saveStaff);
  const setDemoHint = useMutation(api.practice.setDemoHint);
  const documentBrand = useDocumentBrand();
  const practice = me?.practice;
  const [funds, setFunds] = useState<string[] | null>(null);
  const selectedFunds = funds ?? practice?.acceptedFunds ?? [];

  if (!practice || !token)
    return <p className="text-sm">Loading practice settings…</p>;

  async function onPractice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !practice) return;
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    try {
      await update({
        token,
        name: String(data.get("name") ?? ""),
        practiceNumber: String(data.get("practiceNumber") ?? ""),
        address: String(data.get("address") ?? ""),
        city: String(data.get("city") ?? ""),
        phone: String(data.get("phone") ?? ""),
        email: String(data.get("email") ?? ""),
        acceptedFunds: selectedFunds,
      });
      toast.success("Practice saved");
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  const meta = SETTINGS_SECTIONS.find((item) => item.id === section) ?? SETTINGS_SECTIONS[0];
  const allowed: readonly string[] = QUALIFICATIONS_BY_KIND[practice.kind ?? "clinic"] ?? [...QUALIFICATIONS];
  return (
    <div>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Practice
      </Link>
      <PageHeader eyebrow={practice.name} title={meta.title} description={meta.description} />
      <Tabs value={section}>
        <TabsContent value="practice" className="mt-2">
          <form
            onSubmit={onPractice}
            className="grid max-w-3xl gap-4 rounded-xl bg-white p-5 border border-border sm:grid-cols-2"
          >
            <Field
              label="Type of practice"
              hint="Fixed when the practice was registered. Meerkat support can correct it."
            >
              <Input value={workplaceLabel(practice.kind ?? "clinic", practice.discipline)} readOnly disabled />
            </Field>
            <Field label="Name">
              <Input
                name="name"
                defaultValue={practice.name}
                className=""
                required
              />
            </Field>
            <Field label="Practice number">
              <Input
                name="practiceNumber"
                defaultValue={practice.practiceNumber}
                className=""
                required
              />
            </Field>
            <Field label="Address">
              <Input
                name="address"
                defaultValue={practice.address}
                className=""
              />
            </Field>
            <Field label="City">
              <Input
                name="city"
                defaultValue={practice.city}
                className=""
                required
              />
            </Field>
            <Field label="Phone">
              <Input
                name="phone"
                defaultValue={practice.phone}
                className=""
              />
            </Field>
            <Field label="Email">
              <Input
                name="email"
                defaultValue={practice.email}
                className=""
              />
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-2 text-sm font-medium">Accepted funds</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {FUNDS.map((fund) => (
                  <label
                    key={fund.fund}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFunds.includes(fund.fund)}
                      onChange={(event) =>
                        setFunds((current) => {
                          const list = current ?? selectedFunds;
                          return event.target.checked
                            ? [...list, fund.fund]
                            : list.filter((item) => item !== fund.fund);
                        })
                      }
                    />
                    {fund.fund}
                    {fund.pilot ? " (pilot)" : ""}
                  </label>
                ))}
              </div>
            </div>
            <Button type="submit" className="w-fit">
              Save practice
            </Button>
          </form>
        </TabsContent>
        <TabsContent value="doctors" className="mt-2 grid gap-3">
          {(doctors ?? []).map((doctor) => (
            <form
              key={doctor._id}
              className="grid gap-3 rounded-xl bg-white p-4 border border-border sm:grid-cols-4"
              onSubmit={(event) => {
                event.preventDefault();
                const formElement = event.currentTarget;
                const data = new FormData(formElement);
                void saveDoctor({
                  token,
                  doctorId: doctor._id,
                  name: String(data.get("name") ?? ""),
                  qualification: String(data.get("qualification") ?? ""),
                  providerNumber: String(data.get("providerNumber") ?? ""),
                  active: data.get("active") === "on",
                })
                  .then(() => toast.success("Doctor saved"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              <Input name="name" defaultValue={doctor.name} className="h-9" />
              <select
                name="qualification"
                className={selectClass}
                defaultValue={doctor.qualification}
              >
                {QUALIFICATIONS.filter(
                  (qualification) => allowed.includes(qualification) || qualification === doctor.qualification,
                ).map((qualification) => (
                  <option key={qualification}>{qualification}</option>
                ))}
              </select>
              <Input
                name="providerNumber"
                defaultValue={doctor.providerNumber}
                className="h-9"
              />
              <div className="flex items-center gap-3">
                <label className="text-sm">
                  <input
                    name="active"
                    type="checkbox"
                    defaultChecked={doctor.active}
                  />{" "}
                  Active
                </label>
                <Button type="submit" size="sm">
                  Save
                </Button>
              </div>
            </form>
          ))}
          <form
            className="grid gap-3 rounded-xl bg-white p-4 border border-border sm:grid-cols-4"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const data = new FormData(formElement);
              void saveDoctor({
                token,
                name: String(data.get("name") ?? ""),
                qualification: String(data.get("qualification") ?? ""),
                providerNumber: String(data.get("providerNumber") ?? ""),
                active: true,
              })
                .then(() => {
                  toast.success("Doctor added");
                  formElement.reset();
                })
                .catch((error) => toast.error(errorText(error)));
            }}
          >
            <Input
              name="name"
              placeholder="Doctor name"
              className="h-9"
              required
            />
            <select
              name="qualification"
              className={selectClass}
              defaultValue={
                (
                  {
                    dental: "Dentist",
                    optometry: "Optometrist",
                    pharmacy: "Pharmacist",
                    radiology: "Radiologist",
                    pathology: "Pathologist",
                    physio: "Physiotherapist",
                    specialist: "Specialist",
                    other: "Other health professional",
                  } as Record<string, string>
                )[practice.kind ?? "clinic"] ?? "General practitioner"
              }
            >
              {allowed.map((qualification) => (
                <option key={qualification}>{qualification}</option>
              ))}
            </select>
            <Input
              name="providerNumber"
              placeholder="13-digit provider number"
              className="h-9"
              required
            />
            <Button type="submit" className="h-9">
              Add doctor
            </Button>
          </form>
        </TabsContent>
        <TabsContent value="hours" className="mt-2">
          {token && doctors ? <DiaryHours token={token} doctors={doctors} /> : null}
        </TabsContent>
        <TabsContent value="prices" className="mt-2">
          <Button
            variant="secondary"
            className="mb-3 h-9"
            onClick={() =>
              void loadBenchmarks({ token })
                .then(() => toast.success("Benchmark prices loaded"))
                .catch((error) => toast.error(errorText(error)))
            }
          >
            Use sample benchmark prices
          </Button>
          <div className="grid">
            {(prices ?? []).map((price) => (
              <form
                key={price._id}
                className="grid items-center gap-3 row-item bg-white px-4 py-3 sm:grid-cols-[1fr_140px_auto]"
                onSubmit={(event) => {
                  event.preventDefault();
                  const cents = parseNad(
                    String(
                      new FormData(event.currentTarget).get("price") ?? "",
                    ),
                  );
                  if (cents === null)
                    return toast.error("Enter a price like 450.00");
                  void savePrice({
                    token,
                    tariffCode: price.tariffCode,
                    price: cents,
                  })
                    .then(() => toast.success("Price saved"))
                    .catch((error) => toast.error(errorText(error)));
                }}
              >
                <div>
                  <p className="font-bold">{price.tariffCode}</p>
                  <p className="text-sm text-muted-foreground">
                    {price.description}
                  </p>
                </div>
                <Input
                  name="price"
                  defaultValue={(price.price / 100).toFixed(2)}
                  className="h-9"
                />
                <Button type="submit" size="sm">
                  Save {nad(price.price)}
                </Button>
              </form>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="tax" className="mt-2">
          {token && me?.practice ? <TaxSettings token={token} practice={me.practice} /> : null}
        </TabsContent>
        <TabsContent value="look" className="mt-2">
          {token && me?.practice ? <LookAndFeel token={token} brand={me.practice.brand} logoUrl={me.practice.logoUrl} /> : null}
        </TabsContent>
        <TabsContent value="documents" className="mt-2">
          {token && me?.practice && documentBrand ? (
            <DocumentDesigner token={token} brand={documentBrand} vatRegistered={me.practice.vatRegistered} />
          ) : null}
        </TabsContent>
        <TabsContent value="customise" className="mt-2">
          {token && me?.practice ? (
            <CustomiseSettings
              token={token}
              practice={{ kind: me.practice.kind ?? "clinic", discipline: me.practice.discipline ?? "", tools: me.practice.tools ?? null }}
            />
          ) : null}
        </TabsContent>
        <TabsContent value="team" className="mt-2 grid gap-3">
          {(team ?? []).map((person) => (
            <div
              key={person.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 border border-border"
            >
              <div>
                <p className="font-bold">{person.name}</p>
                <p className="text-sm text-muted-foreground">
                  {person.email} · {ROLE_LABEL[person.role]}
                </p>
              </div>
              {person.demoHint ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void setDemoHint({
                      token,
                      userId: person.id as Id<"users">,
                      demoHint: false,
                    }).then(() => toast.success("Demo hint turned off"))
                  }
                >
                  Turn off demo code
                </Button>
              ) : null}
            </div>
          ))}
          <form
            className="grid gap-3 rounded-xl bg-white p-4 border border-border sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const data = new FormData(formElement);
              void saveStaff({
                token,
                name: String(data.get("name") ?? ""),
                email: String(data.get("email") ?? ""),
                role: String(data.get("role") ?? "secretary") as
                  "practice_admin" | "doctor" | "secretary",
                password: String(data.get("password") ?? ""),
                active: true,
              })
                .then(() => {
                  toast.success(
                    "Staff account created. They can sign in with this password.",
                  );
                  formElement.reset();
                })
                .catch((error) => toast.error(errorText(error)));
            }}
          >
            <Field label="Name">
              <Input name="name" required className="h-9" />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" required className="h-9" />
            </Field>
            <Field label="Role">
              <select
                name="role"
                className={selectClass}
                defaultValue="secretary"
              >
                <option value="secretary">Secretary</option>
                <option value="doctor">Doctor</option>
                <option value="practice_admin">Practice admin</option>
              </select>
            </Field>
            <Field label="Temporary password">
              <Input name="password" required className="h-9" />
            </Field>
            <Button type="submit" className="h-9 w-fit">
              Add staff
            </Button>
          </form>
        </TabsContent>
      </Tabs>
    </div>
  );
}
