import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Connectify Chat",
  description: "Private, real-time conversations with Connectify."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
