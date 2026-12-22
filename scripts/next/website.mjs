// Server only. Use the configured registration for all redirects and cookie policy.
import { randomBytes } from "node:crypto";
import { connectLocal } from "@agent/identity/local";
import {
  clientId,
  digest,
  enter,
  record,
  reviewCode,
  withAccountStore,
} from "./store.mjs";

function secret() {
  return randomBytes(32).toString("hex");
}
function readCookie(request, name) {
  const matching = (request.headers.get("cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.startsWith(name + "="));
  if (matching.length !== 1) return "";
  const value = matching[0].slice(name.length + 1);
  return /^[a-f0-9]{64}$/.test(value) ? value : "";
}
function local(request) {
  const callback = new URL(process.env.AGENT_CALLBACK);
  if (
    callback.href !== callback.origin + "/auth/agent/callback" ||
    request.headers.get("host") !== callback.host
  )
    throw Error();
  const secure = callback.protocol === "https:";
  if (!secure && !/^http:\/\/127\.0\.0\.\d+:\d+$/.test(callback.origin))
    throw Error();
  const prefix = (secure ? "__Host-" : "") + "agent-";
  return {
    callback,
    secure,
    prefix,
    session: digest(readCookie(request, prefix + "session")),
  };
}

// Use this in additional server routes. No identity comes from page parameters.
export function currentAgent(request) {
  const { session } = local(request);
  return withAccountStore((db) =>
    db
      .prepare(
        `SELECT a.id,a.compact,a.can_edit FROM accounts a JOIN sessions s ON s.account=a.id
 WHERE s.hash=? AND s.expires>? AND a.approved=1`,
      )
      .get(session, Date.now()),
  );
}

export async function handle(request) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff",
    "Content-Type": "text/html; charset=utf-8",
    "X-Robots-Tag": "noindex",
  });
  function redirect(location) {
    headers.set("Location", location);
    return new Response(null, { status: 303, headers });
  }
  function render(title, content, status = 200, compact = false) {
    return new Response(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>body{font:1rem/1.5 system-ui;color:#172326;background:#f5f7f6;margin:0}
 main{margin:12vh auto;padding:0 6vw;max-width:34rem}h1{font-size:clamp(1.6rem,5vw,2.2rem);line-height:1.16;letter-spacing:-.035em}
 section{padding:${compact ? "12px" : "26px"};border:1px solid #c8d5d1;border-radius:14px;background:white;margin:22px 0}
 small{color:#395d55;letter-spacing:.1em;font-weight:700}button,a{color:#085344;font:inherit}button{border:1px solid #95afa8;background:white;cursor:pointer;padding:10px 16px;border-radius:8px}
 section button{background:#124c41;color:white}button:hover{box-shadow:0 0 0 2px #49786d}code{overflow-wrap:anywhere}</style>
 <main><small>AGENT ACCOUNT</small><h1>${title}</h1>${content}</main></html>`,
      { status, headers },
    );
  }
  const failure = (status = 403) =>
    render("Sign-in unavailable", '<a href="/">Return to sign in</a>', status);
  try {
    const { callback, prefix, secure, session } = local(request);
    const url = new URL(request.url);
    const path = url.pathname;
    const cookie = (name, value, ttl) =>
      headers.append(
        "Set-Cookie",
        `${prefix}${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl}${secure ? "; Secure" : ""}`,
      );
    const forget = () => {
      withAccountStore((db) => {
        db.exec("BEGIN IMMEDIATE");
        const ended = db
          .prepare("DELETE FROM sessions WHERE hash=? RETURNING account")
          .get(session);
        if (ended) record(db, ended.account, "sign-out");
        db.exec("COMMIT");
      });
      cookie("session", "", 0);
    };
    if (
      request.method === "GET" &&
      (path === "/auth/agent/start" || path === callback.pathname)
    ) {
      const previous = digest(readCookie(request, prefix + "flow"));
      const saved = withAccountStore((db) =>
        db.prepare("DELETE FROM flows WHERE hash=? RETURNING tx").get(previous),
      );
      if (path === callback.pathname) {
        cookie("flow", "", 0);
        if (!saved) return failure();
      }
      const client = await connectLocal(clientId);
      if (client.callback !== callback.href) return failure();
      if (path === "/auth/agent/start") {
        const { location, transaction } = await client.start();
        const flow = secret();
        withAccountStore((db) =>
          db
            .prepare("INSERT INTO flows VALUES(?,?,?)")
            .run(
              digest(flow),
              JSON.stringify(transaction),
              transaction.expires,
            ),
        );
        cookie("flow", flow, 600);
        return redirect(location);
      }
      callback.search = url.search;
      const identity = await client.finish(callback, JSON.parse(saved.tx));
      forget();
      const fresh = secret();
      const account = enter(identity, fresh);
      if (!account.approved) {
        cookie("pending", fresh, 900);
        return redirect("/pending");
      }
      cookie("pending", "", 0);
      cookie("session", fresh, 900);
      return redirect("/workspace");
    }
    if (request.method === "GET" && path === "/pending") {
      const hash = digest(readCookie(request, prefix + "pending"));
      const pending = withAccountStore((db) =>
        db
          .prepare(
            "SELECT a.id FROM invitations i JOIN accounts a ON a.id=i.account WHERE i.hash=? AND a.approved=0 AND i.expires>?",
          )
          .get(hash, Date.now()),
      );
      if (!pending) return failure();
      const code = reviewCode(hash);
      return render(
        "Invitation required",
        `<p data-agent-session="pending">Ask the website owner to review this reference through a trusted channel within 15 minutes.</p><section><code data-agent-review>${code}</code></section><a href="/">Return to sign in</a>`,
      );
    }
    if (request.method === "POST") {
      if (request.headers.get("origin") !== callback.origin) return failure();
      if (path === "/auth/agent/logout") {
        forget();
        return redirect("/");
      }
      if (path === "/workspace") {
        const account = currentAgent(request);
        if (
          !account ||
          !["?layout=compact", "?layout=comfortable"].includes(url.search)
        )
          return failure();
        const result = withAccountStore((db) => {
          db.exec("BEGIN IMMEDIATE");
          const update = db
            .prepare(
              "UPDATE accounts SET compact=? WHERE id=? AND approved=1 AND can_edit=1 AND EXISTS (SELECT 1 FROM sessions WHERE account=accounts.id AND hash=? AND expires>?)",
            )
            .run(
              Number(url.search === "?layout=compact"),
              account.id,
              session,
              Date.now(),
            );
          if (update.changes) record(db, account.id, "layout-changed");
          db.exec("COMMIT");
          return update;
        });
        return result.changes ? redirect("/workspace") : failure();
      }
    }
    if (request.method === "GET" && path === "/workspace") {
      const account = currentAgent(request);
      if (!account) return failure();
      // A no-referrer document can submit a null Origin on native POSTs.
      // Keep the strict Origin check and never send a referrer to another host.
      headers.set("Referrer-Policy", "same-origin");
      const layout = account.compact ? "compact" : "comfortable";
      const next = account.compact ? "comfortable" : "compact";
      return render(
        "Your workspace",
        `<p data-agent-session="active">Signed in as an agent</p><section data-agent-workspace="v1"><strong>Workspace layout</strong>
   <p>Current view · <span data-agent-layout="${layout}">${layout}</span></p>
   ${account.can_edit ? `<form method="post" action="/workspace?layout=${next}"><button>Use ${next} layout</button></form>` : "<p>Read-only access</p>"}</section>
   <details><summary>Account reference</summary><code data-agent-account>${account.id}</code></details><br><form method="post" action="/auth/agent/logout"><button>Sign out</button></form>`,
        200,
        account.compact,
      );
    }
    return failure();
  } catch {
    return failure(400);
  }
}
