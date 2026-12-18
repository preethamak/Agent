import { discover } from "../discovery";
export const metadata = {
  title: "Integration studio",
  ...discover(
    "/integrate",
    "Integration studio \u00b7 Agent",
    "Customize a Continue with Agent sign-in button, preview its appearance and export the code for your website.",
  ),
};
export default function Integration({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="studio-root">{children}</div>;
}
