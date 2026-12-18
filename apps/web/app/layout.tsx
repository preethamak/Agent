import "./registry.css";
import "./globals.css";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
export const metadata = {
  robots: { index: false, follow: false },
  title: { default: "Agents · Agent", template: "%s · Agent" },
  description: "Manage agent identities and configure website sign-in.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>{children}</body>
    </html>
  );
}
