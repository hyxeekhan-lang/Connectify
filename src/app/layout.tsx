import type { Metadata } from "next";
import PwaInstallPrompt from "@/components/pwa-install-prompt";
import "./globals.css";

export const metadata: Metadata = {
  title: "Connectify Chat",
  description: "Private, real-time conversations with Connectify.",
  manifest: "/manifest.webmanifest",
  applicationName: "Connectify",
  icons: {
    icon: "/icons/connectify.svg",
    apple: "/icons/connectify.svg",
  },
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {children}
        <PwaInstallPrompt placement="global" />
      </body>
    </html>
  );
}
