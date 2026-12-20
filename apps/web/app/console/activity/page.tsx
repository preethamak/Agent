import { redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, History } from "lucide-react";
import { operators } from "../../registry.server";
import { sessionCookie, readDigest } from "../../request.server";

export const metadata = { title: "Workspace activity" };
const labels: Record<string, string> = {
  created: "Agent created",
  renamed: "Agent renamed",
  suspended: "Agent suspended",
  resumed: "Agent resumed",
  enrolled: "Runtime enrolled",
  revoked: "Runtime revoked",
  requested: "Pairing requested",
  cancelled: "Pairing cancelled",
  approved: "Runtime approved",
  site_removed: "Website access removed",
  rotated: "Runtime key rotated",
};

export default async function ActivityPage() {
  const session = await readDigest(sessionCookie);
  const data = session ? await operators.ownerActivity(session) : null;
  if (!data) redirect("/console");
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950">
      <div className="mx-auto max-w-4xl px-5 py-9 sm:px-10 sm:py-16">
        <a
          className="inline-flex items-center gap-2 text-sm text-zinc-700 hover:underline"
          href="/console"
        >
          <ArrowLeft size={16} />
          Agents
        </a>
        <h1 className="mt-7 text-3xl font-semibold tracking-tight sm:text-4xl">
          Workspace activity
        </h1>
        <dl className="mt-8 grid grid-cols-3 gap-3 border-y border-zinc-200 py-6">
          {Object.entries({
            "Enabled agents": data.enabled,
            "Suspended agents": data.suspended,
            "Unrevoked installations": data.installations,
          }).map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col-reverse justify-end gap-1"
            >
              <dt className="wrap-anywhere text-xs text-zinc-600 sm:text-sm">
                {label}
              </dt>
              <dd className="text-3xl font-medium tabular-nums tracking-tight">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <h2 className="mt-10 flex items-center gap-2 text-lg font-semibold tracking-tight">
          <History size={18} />
          Recent changes
        </h2>
        <p className="mt-1 mb-5 text-sm text-zinc-600">
          Latest 25 agent and runtime changes, shown with current agent names.
          Times in UTC.
        </p>
        {data.events.length ? (
          <ol className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white">
            {data.events.map(({ name, action, at }, i) => (
              <li
                key={i}
                className="grid items-baseline gap-1 px-5 py-4 text-sm sm:grid-cols-[11rem_1fr_auto] sm:gap-4"
              >
                <span
                  className={
                    ["revoked", "suspended"].includes(action)
                      ? "font-medium text-rose-800"
                      : "font-medium"
                  }
                >
                  {labels[action] ?? "Access changed"}
                </span>
                <span className="wrap-anywhere text-zinc-700">{name}</span>
                <time dateTime={at} className="font-mono text-xs text-zinc-600">
                  {at.slice(0, 19).replace("T", " ")}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 text-sm">
            <p>No agent changes yet.</p>
            <a
              className="mt-3 inline-flex items-center gap-1 underline underline-offset-4"
              href="/console"
            >
              Register an agent
              <ArrowUpRight size={15} />
            </a>
          </div>
        )}
      </div>
    </main>
  );
}
