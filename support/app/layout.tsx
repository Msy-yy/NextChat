import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./base.css";

export const metadata: Metadata = {
  title: "Unitree Support",
  description:
    "Ask a question about your Unitree robot. Try guided troubleshooting with sample guides.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>{children}</body>
    </html>
  );
}
