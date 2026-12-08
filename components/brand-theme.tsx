"use client";

import { useEffect } from "react";
import { Brand, themeVars } from "@/convex/lib/brand";

const STORAGE_KEY = "meerkat-theme";

/** Puts a practice's colours on the page. Pass null to go back to the Meerkat defaults. */
export function applyBrand(brand: Brand | null, remember = true) {
  const root = document.documentElement;
  const previous = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, string>;
  for (const name of Object.keys(previous)) root.style.removeProperty(name);
  if (!brand) {
    if (remember) localStorage.removeItem(STORAGE_KEY);
    for (const name of Object.keys(themeVars({ palette: "", primary: "#000000", sidebar: "#000000", sidebarStyle: "dark", corners: "soft" }))) {
      root.style.removeProperty(name);
    }
    return;
  }
  const vars = themeVars(brand);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  if (remember) localStorage.setItem(STORAGE_KEY, JSON.stringify(vars));
}

/** Keeps the page in the practice's colours while signed in. */
export function BrandTheme({ brand }: { brand: Brand | null | undefined }) {
  const key = brand ? JSON.stringify(brand) : "";
  useEffect(() => {
    if (brand) applyBrand(brand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/** Runs before the first paint so a branded practice never flashes Meerkat blue. */
export const THEME_BOOT_SCRIPT = `try{var t=JSON.parse(localStorage.getItem("${STORAGE_KEY}")||"{}");for(var k in t)document.documentElement.style.setProperty(k,t[k])}catch(e){}`;
