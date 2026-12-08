"use client";

import { PageHeader } from "@/components/bits";
import { HubCard, HubSection } from "@/components/hub";
import { SETTINGS_SECTIONS } from "@/components/settings/sections";
import { workplaceLabel } from "@/convex/lib/reference";
import { useMe } from "@/lib/session";

const GROUPS = [
  { title: "Your practice", description: "Who you are and who works here.", ids: ["practice", "doctors", "team"] },
  { title: "Diary and billing", description: "When you see patients and what you charge.", ids: ["hours", "prices", "tax"] },
  { title: "Make it yours", description: "How the app and your documents look, and what you record.", ids: ["look", "documents", "customise"] },
] as const;

export default function SettingsHubPage() {
  const { me } = useMe();
  const practice = me?.practice;
  const doctors = me?.setup?.hasDoctor;
  const note = (id: string) => {
    if (!practice) return undefined;
    if (id === "practice") return workplaceLabel(practice.kind ?? "clinic", practice.discipline);
    if (id === "doctors" && !doctors) return "Add your first provider";
    if (id === "prices" && !me?.setup?.hasPrices) return "No prices loaded yet";
    if (id === "tax") return practice.vatRegistered ? `VAT ${practice.vatNumber || "registered"}` : "Not VAT registered";
    if (id === "look") return practice.logoUrl ? "Logo and colours set" : "No logo yet";
    return undefined;
  };
  const warn = (id: string) => (id === "doctors" && !doctors) || (id === "prices" && !me?.setup?.hasPrices);

  return (
    <div>
      <PageHeader eyebrow="Setup" title="Practice" description="Set up the practice once, then fine-tune it as you go. Open a card to change that part." />
      {GROUPS.map((group) => (
        <HubSection key={group.title} title={group.title} description={group.description} columns={3}>
          {group.ids.map((id) => {
            const section = SETTINGS_SECTIONS.find((item) => item.id === id)!;
            return (
              <HubCard
                key={id}
                href={`/settings/${id}`}
                icon={section.art}
                title={section.title}
                description={section.description}
                note={note(id)}
                tone={warn(id) ? "warn" : "default"}
              />
            );
          })}
        </HubSection>
      ))}
      <HubSection title="Records and rules" description="What the system checks, and who did what." columns={3}>
        <HubCard href="/rules" icon="rules" title="Claim rules" description="The checks every claim passes before it is sent to a fund." />
        <HubCard href="/audit" icon="audit" title="Audit log" description="Every change, sign-in and correction, with who made it and when." />
      </HubSection>
    </div>
  );
}
