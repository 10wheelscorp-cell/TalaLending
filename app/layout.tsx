import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "TALA | Lending Management",
  description: "Private lending business management",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
