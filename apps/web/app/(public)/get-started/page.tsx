import {
  ArrowUpRight,
  BookOpen,
  Code2,
  Fingerprint,
  FlaskConical,
} from "lucide-react";
import { discover } from "../../discovery";
import {
  boundary,
  markdown,
  paths,
  parseSelection,
  report,
  steps,
  stepChoices,
  tracks,
} from "../../onboarding";
import { CopyText, Handoff, VisitPrompt } from "../handoff";
import "./start.css";

export const metadata = {
  title: "Get started",
  ...discover(
    "/get-started",
    "Get started · Agent",
    "Add agent login to an existing website, connect an MCP client or verify a returning account in a local trial. Get the same steps as Markdown.",
  ),
};
const icons = { website: Code2, runtime: Fingerprint, trial: FlaskConical };

export default async function GetStarted({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { path: raw, target: pick } = await searchParams;
  const selection = parseSelection(
    raw === undefined ? "website" : typeof raw === "string" ? raw : "",
    Array.isArray(pick) ? "" : pick,
  );
  if (!selection)
    return (
      <div className="bound onboarding">
        <h1>Get started</h1>
        <p className="invalid">
          This setup link is unavailable. Choose a task to start again.
        </p>
        <aside aria-label="Setup options">
          <nav aria-label="Choose your task">
            {paths.map((p) => (
              <a key={p} href={"/get-started?path=" + p}>
                {tracks[p].label}
              </a>
            ))}
          </nav>
        </aside>
      </div>
    );
  const { path, target } = selection;
  const plan = tracks[path];
  const suffix = "?path=" + path + (target ? "&target=" + target : "");
  return (
    <div className="bound onboarding">
      <div className="opening">
        <div>
          <a className="backlink" href="/docs">
            <BookOpen size={16} aria-hidden="true" /> Developer guide
          </a>
          <h1>Get started</h1>
        </div>
        <p>
          Pick a task. Follow the steps here or give the same instructions to
          your coding agent.
        </p>
      </div>
      <div className="reader">
        <aside aria-label="Setup options">
          <nav aria-label="Choose your task">
            {paths.map((p) => {
              const Icon = icons[p];
              return (
                <a
                  key={p}
                  aria-current={path === p ? "page" : undefined}
                  href={"/get-started?path=" + p}
                >
                  <Icon size={19} aria-hidden="true" />
                  {tracks[p].label}
                </a>
              );
            })}
          </nav>
          <nav aria-label="Steps" className="anchors">
            {steps[path].map((s, i) => (
              <a key={s.title} href={"#" + path + "-" + (i + 1)}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {s.title}
              </a>
            ))}
          </nav>
          {path === "website" && (
            <a className="manual" href="/console?setup=website">
              Register a website <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          )}
          <a className="manual" href="/get-started.md">
            All paths in Markdown <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </aside>
        <article>
          <h2>{plan.title}</h2>
          <p className="lede">{plan.intro}</p>
          {plan.options.length > 0 && (
            <nav className="options" aria-label={plan.choice}>
              <strong>{plan.choice}</strong>
              <a
                href={"/get-started?path=" + path}
                aria-current={!target ? "page" : undefined}
              >
                All
              </a>
              {plan.options.map((o) => (
                <a
                  key={o.id}
                  aria-current={target === o.id ? "page" : undefined}
                  href={"/get-started?path=" + path + "&target=" + o.id}
                >
                  {o.name}
                </a>
              ))}
            </nav>
          )}
          <Handoff
            path={path}
            target={target}
            href={"/get-started.md" + suffix}
            guide={markdown(path, target)}
          />
          {path === "runtime" && <VisitPrompt />}
          <p className="notice">{boundary}</p>
          {steps[path].map((s, i) => (
            <section key={s.title} id={path + "-" + (i + 1)}>
              <h3>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {s.title}
              </h3>
              <p>{s.body}</p>
              {s.commands && <Snippet code={s.commands} label={s.title} />}
              {stepChoices(path, i, target).map((o) => (
                <div key={o.id} className="variant">
                  <h4>{o.name}</h4>
                  <p>{o.detail}</p>
                  <Snippet code={o.command} label={o.name} />
                </div>
              ))}
              {s.owner && (
                <p className="owner">
                  <strong>Owner action</strong>
                  {s.owner}
                </p>
              )}
              <p className="evidence">
                <strong>Check</strong>
                {s.check}
              </p>
            </section>
          ))}
          <section className="report">
            <h3>Completion report</h3>
            <p>{report}</p>
            <a className="solid" href={plan.href}>
              {plan.action} <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </section>
        </article>
      </div>
    </div>
  );
}
function Snippet({ code, label }: { code: string; label: string }) {
  return (
    <div className="snippet">
      <pre>
        <code>{code}</code>
      </pre>
      <CopyText label={"Copy commands for " + label} text={code} compact />
    </div>
  );
}
