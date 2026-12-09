import { Building2, CalendarClock, Coins, FileText, Landmark, Palette, SlidersHorizontal, Stethoscope, UsersRound } from "lucide-react";

/** The parts of practice setup, each on its own page. */
export const SETTINGS_SECTIONS = [
  { id: "practice", art: "practice" as const, title: "Practice details", description: "Name, practice number, address, contact details and the medical aids you accept.", icon: Building2 },
  { id: "doctors", art: "providers" as const, title: "Providers", description: "The doctors and other providers who see patients, with their provider numbers.", icon: Stethoscope },
  { id: "team", art: "team" as const, title: "Team and access", description: "Reception, billing and admin staff, and what each person can do.", icon: UsersRound },
  { id: "hours", art: "hours" as const, title: "Diary hours", description: "When each provider works, so the diary only offers open times.", icon: CalendarClock },
  { id: "prices", art: "prices" as const, title: "Prices", description: "Your tariff prices for cash and medical aid patients.", icon: Coins },
  { id: "tax", art: "tax" as const, title: "Tax and banking", description: "VAT registration, VAT number and rate, and your bank account.", icon: Landmark },
  { id: "look", art: "look" as const, title: "Look and feel", description: "Your logo, colours, navigation style and corners.", icon: Palette },
  { id: "documents", art: "documents" as const, title: "Documents", description: "Templates for invoices, quotes, statements and receipts, with live preview.", icon: FileText },
  { id: "customise", art: "customise" as const, title: "Customise", description: "Clinical tools, your own fields on patients and visits, and your own forms.", icon: SlidersHorizontal },
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];
