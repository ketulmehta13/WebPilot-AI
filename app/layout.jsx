import { Geist_Mono, Inter } from "next/font/google";
import { Providers } from "@/components/shared/providers";
import { SiteAnalytics } from "@/components/shared/site-analytics";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata = {
  title: { default: "WebPilot AI", template: "%s | WebPilot AI" },
  description: "Describe a web task in plain language and watch an AI agent carry it out in a real browser.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      {/* Browser extensions such as ColorZilla add attributes to <body> before React loads. */}
      <body suppressHydrationWarning className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
        <SiteAnalytics />
      </body>
    </html>
  );
}
