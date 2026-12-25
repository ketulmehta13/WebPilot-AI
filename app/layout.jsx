import { B612, B612_Mono } from "next/font/google";
import { Providers } from "@/components/shared/providers";
import "./globals.css";

const sans = B612({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-b612" });
const mono = B612_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-b612-mono" });

export const metadata = {
  title: { default: "WebPilot AI", template: "%s | WebPilot AI" },
  description: "Describe a web task in plain language and watch an AI agent carry it out in a real browser.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
