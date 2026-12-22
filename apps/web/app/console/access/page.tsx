import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ArrowLeft, Globe, Laptop } from "lucide-react";
import { operators, enrollment } from "../../registry.server";
import {
  requestAllowed,
  readDigest,
  sessionCookie,
} from "../../request.server";
import { RegistryError } from "@agent/registry";
export const metadata = {
  title: "Website access",
  robots: { index: false, follow: false },
};
async function remove(form: FormData) {
  "use server";
  const session = await readDigest(sessionCookie),
    action = form.get("operation");
  if (
    !session ||
    !(await requestAllowed()) ||
    (action !== "removeSite" && action !== "cancel" && action !== "revoke")
  )
    redirect("/console");
  try {
    await enrollment.manage(
      session,
      String(form.get("workspace")),
      String(form.get("agent")),
      action === "removeSite"
        ? {
            action,
            id: String(form.get("id")),
            site: String(form.get("site") ?? ""),
          }
        : { action, id: String(form.get("id")) },
    );
  } catch (error) {
    if (error instanceof RegistryError) redirect("/console/access?changed=1");
    throw error;
  }
  revalidatePath("/console");
  revalidatePath("/console/access");
}
export default async function Access({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    changed?: string;
    status?: string | string[];
  }>;
}) {
  const session = await readDigest(sessionCookie);
  const data = session ? await operators.access(session) : null;
  if (!data) redirect("/console");
  const { q, changed, status } = await searchParams;
  const filter =
    status === "allowed" || status === "pending" || status === "unavailable"
      ? status
      : "all";
  const query = typeof q === "string" ? q.trim().slice(0, 120) : "";
  const byRuntime = new Map<string, typeof data.rows>();
  for (const row of data.rows) {
    const group = byRuntime.get(row.id);
    if (group) group.push(row);
    else byRuntime.set(row.id, [row]);
  }
  const groups = Array.from(byRuntime.values());
  const visible = groups.filter((rows) =>
    rows.some(
      (r) =>
        (filter === "all" ||
          filter ===
            (r.pending
              ? "pending"
              : r.available
                ? "allowed"
                : "unavailable")) &&
        [r.name, r.label, r.host, r.id.slice(-8)].some((s) =>
          s.toLowerCase().includes(query.toLowerCase()),
        ),
    ),
  );
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950">
      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-10 sm:py-16">
        <a
          href="/console"
          className="inline-flex items-center gap-2 text-sm hover:underline"
        >
          <ArrowLeft size={16} /> Agents
        </a>
        <h1 className="mt-8 text-3xl font-semibold tracking-tight sm:text-4xl">
          Website access
        </h1>
        <p className="mt-2 wrap-anywhere text-sm text-zinc-600">
          {data.owner} · Workspace owner
        </p>
        <p className="mt-5 max-w-xl text-sm leading-6 text-zinc-700">
          Review which runtimes can request a new sign-in. Each website controls
          membership, in-app permissions and existing sessions. Matching
          connections show all their websites so you can review the impact
          before revoking access.
        </p>
        <dl className="my-7 grid grid-cols-3 gap-3 border-y border-zinc-200 py-5">
          {Object.entries({
            Runtimes: groups.filter((g) => !g[0].pending).length,
            "Allowed sites": new Set(
              data.rows.filter((r) => r.available).map((r) => r.host),
            ).size,
            Pending: groups.filter((g) => g[0].pending).length,
          }).map(([name, value]) => (
            <div key={name} className="flex flex-col-reverse">
              <dt className="text-sm text-zinc-600">{name}</dt>
              <dd className="text-3xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {changed === "1" && (
          <p role="alert">
            Access changed or the request expired. Review the current list.
          </p>
        )}
        {groups.length > 0 && (
          <form
            className="mb-6 flex flex-wrap items-center gap-3"
            action="/console/access"
          >
            <input
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              type="search"
              aria-label="Find access"
              name="q"
              placeholder="Agent, device, site or reference"
              defaultValue={query}
              maxLength={120}
            />
            <select
              name="status"
              aria-label="Access status"
              defaultValue={filter}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">All access</option>
              <option value="allowed">Sign-in allowed</option>
              <option value="pending">Pending</option>
              <option value="unavailable">Unavailable</option>
            </select>
            <button className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white">
              Search
            </button>
            {(query || filter !== "all") && (
              <a className="text-sm underline" href="/console/access">
                Clear
              </a>
            )}
          </form>
        )}
        {!groups.length ? (
          <section>
            <h2 className="font-semibold">No runtimes connected</h2>
            <p className="my-3 text-sm text-zinc-600">
              Choose an agent and pair a runtime to grant website access.
            </p>
            <a href="/console" className="text-sm text-indigo-800 underline">
              Manage agents
            </a>
          </section>
        ) : !visible.length ? (
          <p>No matching access</p>
        ) : (
          visible.map((rows) => {
            const r = rows[0];
            return (
              <section
                key={r.id}
                className="mb-4 rounded-2xl border border-zinc-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex min-w-0 items-center gap-2 wrap-anywhere font-semibold">
                    <Laptop className="shrink-0" size={18} />
                    {r.name} · {r.label}
                  </h2>
                  <a
                    className="text-sm text-indigo-800 underline underline-offset-4"
                    href={"/console#agent-" + r.agent}
                  >
                    View agent
                  </a>
                </div>
                <p className="mt-1 text-xs text-zinc-600">
                  Connection reference <code>{r.id.slice(-8)}</code>
                </p>
                {r.pending && r.expires && (
                  <p className="mt-3 text-sm text-amber-900">
                    {r.proof
                      ? "Review the fingerprint in runtime settings"
                      : "Waiting for device proof"}{" "}
                    · Expires {r.expires.toISOString().slice(11, 19)} UTC
                  </p>
                )}
                <ul className="my-4 divide-y divide-zinc-100">
                  {rows.map((site) => (
                    <li
                      key={site.site}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                        <Globe size={15} className="shrink-0 text-zinc-500" />
                        {site.host}
                      </span>
                      <span
                        className={
                          site.available ? "text-emerald-800" : "text-zinc-600"
                        }
                      >
                        {r.pending
                          ? "Pending"
                          : !r.enabled
                            ? "Agent suspended"
                            : site.available
                              ? "Sign-in allowed"
                              : "Unavailable"}
                      </span>
                      {site.removable && (
                        <details className="basis-full">
                          <summary className="cursor-pointer text-sm text-rose-800">
                            Remove access to {site.host}
                          </summary>
                          <p className="my-2 text-zinc-700">
                            Block new sign-ins to {site.host} on this runtime
                            and cancel any pending key rotation. Other sites
                            stay connected. Existing sessions are managed by the
                            website.
                          </p>
                          <form action={remove}>
                            <input
                              type="hidden"
                              name="workspace"
                              value={data.workspace}
                            />
                            <input type="hidden" name="agent" value={r.agent} />
                            <input type="hidden" name="id" value={r.id} />
                            <input
                              type="hidden"
                              name="site"
                              value={site.site}
                            />
                            <button
                              className="rounded-lg bg-rose-800 px-4 py-2 text-white"
                              name="operation"
                              value="removeSite"
                            >
                              Confirm removal from {site.host}
                            </button>
                          </form>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-rose-800">
                    {r.pending ? "Cancel pairing" : "Revoke runtime"}
                  </summary>
                  <p className="my-3 text-sm text-zinc-700">
                    {r.pending
                      ? "Cancel this request without affecting any existing runtime."
                      : "Block new sign-ins from this runtime for every site listed above. Other runtimes keep their own access."}
                  </p>
                  <form action={remove}>
                    <input
                      type="hidden"
                      name="workspace"
                      value={data.workspace}
                    />
                    <input type="hidden" name="agent" value={r.agent} />
                    <input type="hidden" name="id" value={r.id} />
                    <button
                      className="rounded-lg bg-rose-800 px-4 py-2 text-sm text-white"
                      name="operation"
                      value={r.pending ? "cancel" : "revoke"}
                    >
                      {r.pending
                        ? "Confirm cancellation"
                        : "Confirm revocation"}
                    </button>
                  </form>
                </details>
              </section>
            );
          })
        )}
      </div>
    </main>
  );
}
