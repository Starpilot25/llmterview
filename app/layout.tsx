import type { Metadata, Viewport } from "next";
import { Reveal } from "@/components/Reveal";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LLMterview — Practice behavioral interviews by voice", template: "%s · LLMterview" },
  description: "Practice a behavioral interview by voice with an AI interviewer, then get a specific feedback report.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5fb" },
    { media: "(prefers-color-scheme: dark)", color: "#101016" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="backdrop" aria-hidden>
          <span />
        </div>
        {children}
        <Reveal />
      </body>
    </html>
  );
}
