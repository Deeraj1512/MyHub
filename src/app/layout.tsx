import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Favicon / Apple touch icon point straight at the static logo file in /public.
// Never route these through an API: published/static hosts may not run the
// backend, and a dead API would break the icon everywhere. A plain static
// file always works — on the dev server, on the preview, and on any host.
const ICON = "/hub-icon-default.png?v=m1";

export const metadata: Metadata = {
  title: "MyHub — Your Personal App Host",
  description:
    "Your own mini hosting platform: upload a zip or sync from GitHub, and every app of yours lives under one roof. Your apps. Your rules. $0/month.",
  keywords: ["MyHub", "app host", "personal hosting", "deploy", "zip upload", "GitHub sync"],
  manifest: "/manifest.webmanifest",
  icons: {
    icon: ICON,
    shortcut: ICON,
    apple: ICON,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
