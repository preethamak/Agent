export const metadata = { title: "Integration studio" };
export default function Integration({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="studio-root">{children}</div>;
}
