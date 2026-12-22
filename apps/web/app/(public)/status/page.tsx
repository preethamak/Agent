import { CircleCheck, CircleAlert, Minus } from "lucide-react";
import { pilotIssuer } from "../../platform.server";
import { statusReader } from "../../service-status";
import "../docs/guide.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Service status",
  description: "Current availability of Agent ID's public sign-in endpoints.",
  robots: { index: false, follow: false },
};
const read = statusReader();

export default async function Status() {
  const result = await read(pilotIssuer);
  const checks = [
    ["Website", "This page loaded in your browser.", true],
    [
      "Issuer",
      "The sign-in service responded to its health check.",
      result?.http,
    ],
    [
      "OpenID configuration",
      "The issuer and endpoint addresses match this deployment.",
      result?.discovery,
    ],
    [
      "Public keys",
      "The issuer published a key set with a key identifier.",
      result?.keys,
    ],
  ] as const;
  return (
    <div className="bound guide">
      <nav aria-label="Status topics">
        <a href="#services">Current checks</a>
        <a href="#scope">Coverage</a>
        <a href="/security">Security and recovery</a>
      </nav>
      <article>
        <section id="services">
          <h1>Service status</h1>
          <p>
            {result ? (
              <>
                Checked{" "}
                <time dateTime={result.checkedAt}>
                  {result.checkedAt.slice(0, 19).replace("T", " ")} UTC
                </time>
                . Results can be reused for one minute.
              </>
            ) : (
              "Issuer checks are off for this deployment."
            )}
          </p>
          <dl className="mt-8 divide-y divide-zinc-200 border-y border-zinc-200">
            {checks.map(([name, description, ok]) => {
              const Icon =
                ok === undefined ? Minus : ok ? CircleCheck : CircleAlert;
              return (
                <div
                  key={name}
                  className="flex flex-wrap items-start justify-between gap-3 py-5"
                >
                  <dt className="min-w-0 flex-1 basis-72 font-semibold">
                    {name}
                    <span className="mt-1 block text-sm font-normal text-zinc-600">
                      {ok === undefined
                        ? "No check configured."
                        : ok
                          ? description
                          : "No valid response was received. Try again shortly."}
                    </span>
                  </dt>
                  <dd
                    className={
                      "flex items-center gap-2 text-sm font-medium " +
                      (ok === undefined
                        ? "text-zinc-600"
                        : ok
                          ? "text-emerald-800"
                          : "text-amber-900")
                    }
                  >
                    <Icon size={16} aria-hidden="true" />
                    {ok === undefined
                      ? "Unchecked"
                      : ok
                        ? "Available"
                        : "Check failed"}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
        <section id="scope">
          <h2>What these checks cover</h2>
          <p>
            These checks run when someone opens this page. They do not sign in,
            verify a passkey, access a website account or test a partner’s
            callback. No uptime history is available yet.
          </p>
          <p>
            For an expired sign-in, close the approval window and start again
            from the website in one tab. If it still fails, record the time and
            the step where it stopped. Keep callback links, passkeys and
            approval codes private.
          </p>
          <p>
            <a href="/security">Review identity and access</a> or{" "}
            <a href="/docs">check your integration</a>.
          </p>
        </section>
      </article>
    </div>
  );
}
