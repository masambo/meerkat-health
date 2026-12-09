/** Practice branding: colours for the app and settings for printed documents. Pure, so the browser can use it too. */

export type SidebarStyle = "dark" | "light" | "brand";
export type Corners = "soft" | "round" | "square";
export type Brand = { palette: string; primary: string; sidebar: string; sidebarStyle: SidebarStyle; corners: Corners };

export const PALETTES: { id: string; name: string; primary: string; sidebar: string }[] = [
  { id: "sunshine", name: "Charcoal and sunshine", primary: "#262624", sidebar: "#262624" },
  { id: "meerkat", name: "Meerkat blue", primary: "#2866b5", sidebar: "#102d54" },
  { id: "ocean", name: "Ocean", primary: "#0369a1", sidebar: "#0c2536" },
  { id: "teal", name: "Teal", primary: "#0f766e", sidebar: "#0b2724" },
  { id: "emerald", name: "Emerald", primary: "#047857", sidebar: "#0a2219" },
  { id: "forest", name: "Forest", primary: "#4d7c0f", sidebar: "#18230b" },
  { id: "sunset", name: "Desert sunset", primary: "#c2410c", sidebar: "#2a160c" },
  { id: "rose", name: "Rose", primary: "#be123c", sidebar: "#2a0d16" },
  { id: "plum", name: "Plum", primary: "#7e22ce", sidebar: "#1d1030" },
  { id: "gold", name: "Charcoal and gold", primary: "#a16207", sidebar: "#1c1917" },
  { id: "slate", name: "Slate", primary: "#334155", sidebar: "#0f172a" },
];

export const DEFAULT_BRAND: Brand = { palette: "sunshine", primary: "#262624", sidebar: "#262624", sidebarStyle: "dark", corners: "soft" };

/** The warm accent of the default palette; other palettes take a light tint of their main colour. */
const SUNSHINE = "#fbd65a";

export const RADIUS: Record<Corners, string> = { square: "0.375rem", soft: "0.875rem", round: "1.25rem" };

/* ---------------- Colour maths ---------------- */

export const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

function rgb(hex: string) {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex(parts: number[]) {
  return `#${parts.map((part) => Math.round(Math.min(255, Math.max(0, part))).toString(16).padStart(2, "0")).join("")}`;
}

/** Mixes two colours: amount 0 gives a, 1 gives b. */
export function mix(a: string, b: string, amount: number) {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex(x.map((part, index) => part + (y[index] - part) * amount));
}

export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((part) => {
    const channel = part / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const INK = "#0b172d";

/** White or dark text, whichever reads better on the colour. */
export function readableOn(hex: string) {
  return contrast(hex, "#ffffff") >= contrast(hex, INK) ? "#ffffff" : INK;
}

/** The CSS variables that skin the app. */
export function themeVars(brand: Brand): Record<string, string> {
  const primary = brand.primary;
  const background = brand.sidebarStyle === "light" ? "#ffffff" : brand.sidebarStyle === "brand" ? primary : brand.sidebar;
  const ink = readableOn(background);
  const sunshine = brand.palette === "sunshine";
  const highlight = sunshine ? SUNSHINE : mix(primary, "#ffffff", 0.62);
  // Dark surfaces (the open page in the navigation, feature panels) use the navigation colour when it is dark.
  const surface = brand.sidebarStyle === "dark" ? brand.sidebar : primary;
  return {
    "--primary": primary,
    "--primary-foreground": readableOn(primary),
    "--ring": primary,
    "--secondary": sunshine ? "#f1efe7" : mix(primary, "#ffffff", 0.93),
    "--accent": sunshine ? "#f1efe7" : mix(primary, "#ffffff", 0.93),
    "--highlight": highlight,
    "--highlight-foreground": readableOn(highlight),
    "--ink": surface,
    "--ink-foreground": readableOn(surface),
    "--chart-1": primary,
    "--chart-2": highlight,
    "--chart-3": mix(primary, "#ffffff", 0.35),
    "--chart-4": mix(primary, "#ffffff", 0.6),
    "--radius": RADIUS[brand.corners],
    "--sidebar": background,
    "--sidebar-foreground": ink,
    "--sidebar-muted": mix(ink, background, 0.35),
    "--sidebar-accent": mix(ink, background, 0.9),
    "--sidebar-accent-foreground": ink,
    "--sidebar-border": mix(ink, background, 0.88),
    "--sidebar-primary": brand.sidebarStyle === "light" ? primary : highlight,
    "--sidebar-primary-foreground": readableOn(brand.sidebarStyle === "light" ? primary : highlight),
    "--sidebar-chip": brand.sidebarStyle === "brand" ? mix(ink, background, 0.8) : primary,
    "--sidebar-chip-foreground": brand.sidebarStyle === "brand" ? ink : readableOn(primary),
    "--sidebar-logo-tile": brand.sidebarStyle === "light" ? "transparent" : "#ffffff",
  };
}

/** Refuses colours that cannot be read: primary is used for links and buttons on white. */
export function brandProblem(brand: Brand) {
  if (!isHex(brand.primary) || !isHex(brand.sidebar)) return "Colours must be six-digit hex codes, like #2866b5.";
  if (contrast(brand.primary, "#ffffff") < 3) return "The main colour is too light to read on white. Choose a darker shade.";
  if (brand.sidebarStyle === "dark" && contrast(brand.sidebar, "#ffffff") < 4.5) return "The sidebar colour is too light for white text. Choose a darker shade or the light sidebar.";
  return null;
}

/* ---------------- Documents ---------------- */

export const TEMPLATES = [
  { id: "classic", name: "Classic", description: "Logo and details left, title right, clean rules." },
  { id: "band", name: "Colour band", description: "A full-width band in your colour across the top." },
  { id: "minimal", name: "Minimal", description: "Plenty of white space and a light, large title." },
  { id: "centered", name: "Centred", description: "Logo and name centred, formal and balanced." },
  { id: "sidebar", name: "Side panel", description: "Practice details in a tinted panel down the left." },
  { id: "bold", name: "Bold", description: "A big coloured title and a filled table header." },
  { id: "split", name: "Split", description: "A coloured title block beside your details." },
  { id: "corporate", name: "Corporate", description: "Colour bars top and bottom, filled table header." },
  { id: "elegant", name: "Elegant", description: "Serif type, double rules, a traditional feel." },
  { id: "compact", name: "Compact", description: "Dense and gridded. Fits long invoices on one page." },
] as const;

export type TemplateId = (typeof TEMPLATES)[number]["id"];

export type DocumentSettings = {
  template: TemplateId;
  accent: string;
  font: "sans" | "serif";
  logoSize: "small" | "medium" | "large";
  showLogo: boolean;
  footer: string;
  invoiceNote: string;
  quoteNote: string;
  quoteValidDays: number;
  statementNote: string;
  receiptNote: string;
  bankOnInvoice: boolean;
  bankOnStatement: boolean;
  bankOnQuote: boolean;
  signature: boolean;
};

export const DEFAULT_DOCUMENTS: DocumentSettings = {
  template: "classic",
  accent: "",
  font: "sans",
  logoSize: "medium",
  showLogo: true,
  footer: "",
  invoiceNote: "Payment is due by the date shown. Please use the invoice number as your reference.",
  quoteNote: "This is an estimate. The final fee depends on the treatment needed on the day. Medical aid benefits are not guaranteed.",
  quoteValidDays: 30,
  statementNote: "Please use your name as the payment reference. Contact us with any questions about this statement.",
  receiptNote: "Thank you.",
  bankOnInvoice: true,
  bankOnStatement: true,
  bankOnQuote: false,
  signature: true,
};

export function documentProblem(settings: DocumentSettings) {
  if (!TEMPLATES.some((template) => template.id === settings.template)) return "Choose one of the templates.";
  if (settings.accent && !isHex(settings.accent)) return "The accent colour must be a hex code, like #2866b5.";
  if (settings.accent && contrast(settings.accent, "#ffffff") < 2.5) return "The accent colour is too light to print. Choose a darker shade.";
  for (const [name, value] of [
    ["Footer", settings.footer],
    ["Invoice note", settings.invoiceNote],
    ["Quote note", settings.quoteNote],
    ["Statement note", settings.statementNote],
    ["Receipt note", settings.receiptNote],
  ] as const) {
    if (value.length > 600) return `${name} is too long. Keep it under 600 characters.`;
  }
  if (!Number.isInteger(settings.quoteValidDays) || settings.quoteValidDays < 1 || settings.quoteValidDays > 365) return "Quotes are valid for 1 to 365 days.";
  return null;
}
