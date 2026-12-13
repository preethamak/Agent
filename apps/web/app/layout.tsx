import "./globals.css";
export const metadata = {
  title: "Agent / Integration studio",
  description:
    "Configure the Continue with Agent button and preview your website integration.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
