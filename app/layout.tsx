import localFont from "next/font/local";
import { Outfit } from "next/font/google";
import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import { Toaster } from "@/components/ui/sonner";
import { THEME_BOOT_SCRIPT } from "@/components/brand-theme";
import "./globals.css";

const dejaVu = localFont({
  src: [
    { path: "../public/fonts/DejaVuSans.ttf", weight: "400", style: "normal" },
    {
      path: "../public/fonts/DejaVuSans-Bold.ttf",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-dejavu",
  display: "swap",
});

/** The interface face: a light, geometric sans. DejaVu stays as the fallback. */
const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Meerkat Health", template: "%s · Meerkat Health" },
  description:
    "From consultation to payment. Practice management and medical aid claims for Namibian practices.",
  openGraph: {
    title: "Meerkat Health",
    description: "From consultation to payment.",
    images: ["/brand/link-preview.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} ${dejaVu.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <Providers>{children}</Providers>
        <Toaster position="top-right" />
      </body>
    </html>
  );
}
