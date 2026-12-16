import { redirect } from "next/navigation";
import { passkeys } from "../../registry.server";
import { sessionCookie, readDigest } from "../../request.server";
import { PasskeySettings } from "./settings";

export const metadata = { title: "Passkeys" };
export default async function PasskeysPage() {
  const session = await readDigest(sessionCookie);
  const account = session ? await passkeys.list(session) : null;
  if (!account) redirect("/console");
  return <PasskeySettings key={account.operator} {...account} />;
}
