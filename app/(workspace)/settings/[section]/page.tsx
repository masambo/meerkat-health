"use client";

import { useParams } from "next/navigation";
import { PracticeSettings } from "@/components/settings/practice-settings";
import { SETTINGS_SECTIONS, SettingsSection } from "@/components/settings/sections";

export default function SettingsSectionPage() {
  const params = useParams<{ section: string }>();
  const known = SETTINGS_SECTIONS.some((item) => item.id === params.section);
  if (!known) return <p className="text-sm">That part of the practice setup was not found.</p>;
  return <PracticeSettings section={params.section as SettingsSection} />;
}
