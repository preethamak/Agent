import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { operators } from "../../registry.server";
import {
  sessionCookie,
  readDigest,
  requestAllowed,
} from "../../request.server";
import { ArrowLeft, KeyRound, Monitor } from "lucide-react";
export const metadata = {
  title: "Account security",
  robots: { index: false, follow: false },
};
async function endOthers(form: FormData) {
  "use server";
  const session = await readDigest(sessionCookie);
  if (!session || !(await requestAllowed())) redirect("/console");
  await operators.endOtherSessions(session, String(form.get("operator")));
  revalidatePath("/console/security");
}
export default async function Security() {
  const session = await readDigest(sessionCookie);
  const data = session ? await operators.security(session) : null;
  if (!data) redirect("/console");
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950">
      <div className="mx-auto max-w-2xl px-5 py-10 sm:py-16">
        <a
          href="/console"
          className="inline-flex items-center gap-2 text-sm hover:underline"
        >
          <ArrowLeft size={16} />
          Agents
        </a>
        <h1 className="mt-8 text-3xl font-semibold tracking-tight">
          Account security
        </h1>
        <p className="mt-2 wrap-anywhere text-sm text-zinc-600">
          {data.name} · Personal settings across all workspaces
        </p>
        <section className="my-8 rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="flex items-center gap-3 text-lg font-medium">
            <KeyRound size={19} />
            {data.keys} {data.keys === 1 ? "passkey" : "passkeys"}
          </h2>
          <p className="my-3 text-sm text-zinc-600">
            {data.keys === 1
              ? "Add a second passkey on another device so you can recover your account."
              : "Review your passkeys and retire any you no longer use."}
          </p>
          <a
            className="text-sm font-medium text-indigo-800 underline underline-offset-4"
            href="/console/passkeys"
          >
            Manage passkeys
          </a>
        </section>
        <section className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="flex items-center gap-3 text-lg font-medium">
            <Monitor size={19} />
            Console sessions
          </h2>
          <p className="mt-3 text-sm text-zinc-600">
            This session expires{" "}
            {data.expires.toISOString().slice(0, 16).replace("T", " ")} UTC.
          </p>
          <p role="status" className="my-4 font-medium">
            {data.others
              ? data.others +
                " other active " +
                (data.others === 1 ? "session" : "sessions")
              : "No other active sessions"}
          </p>
          {data.others > 0 && (
            <form action={endOthers}>
              <input type="hidden" name="operator" value={data.operator} />
              <button className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-50">
                Sign out other sessions
              </button>
            </form>
          )}
          <p className="mt-4 text-sm text-zinc-600">
            Signing out affects your console access. Your agents and their
            website sessions stay connected.
          </p>
        </section>
      </div>
    </main>
  );
}
