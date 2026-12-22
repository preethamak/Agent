import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { connect } from "@agent/identity";

// This site owns its accounts, membership decisions and journal. The provider
// knows nothing about the site's records or which agents have been invited.
export async function createJournal({
  issuer,
  client,
  filename,
  inviteOnly = false,
}) {
  const callback = client.redirect_uris[0];
  const auth = await connect({
    issuer,
    id: client.client_id,
    secret: client.client_secret,
    privateKey: client.privateKey,
    callback,
    testOnly: true,
  });
  return journalServer({ auth, callback, filename, inviteOnly });
}

export function journalServer({
  tls,
  auth,
  signInLink = '<a href="/auth/agent/start">Continue with Agent</a>',
  callback,
  filename,
  inviteOnly = false,
}) {
  const { origin, host, pathname } = new URL(callback);
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS agent_accounts (
   id INTEGER PRIMARY KEY, issuer TEXT NOT NULL, subject TEXT NOT NULL,
   approved INTEGER NOT NULL DEFAULT 0, revisions INTEGER NOT NULL DEFAULT 0,
   UNIQUE (issuer,subject)
 )`);
  const resolveAccount =
    db.prepare(`INSERT INTO agent_accounts (issuer,subject,approved) VALUES (?,?,?)
  ON CONFLICT (issuer,subject) DO UPDATE SET issuer=excluded.issuer
  RETURNING id,approved`);
  const accountById = db.prepare(
    "SELECT revisions,approved FROM agent_accounts WHERE id=?",
  );
  const save = db.prepare(
    "UPDATE agent_accounts SET revisions=revisions+1 WHERE id=? AND approved=1",
  );
  const flows = new Map(),
    sessions = new Map();
  const sweep = setInterval(() => {
    for (const map of [flows, sessions])
      for (const [id, item] of map)
        if (item.expires <= Date.now()) map.delete(id);
  }, 60000);
  sweep.unref();

  const handle = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    function render(title, body, status = 200) {
      res.statusCode = status;
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
     <title>${title} · Fieldnotes</title><style>
     body{background:#f6f6f2;color:#222922;font:16px/1.55 system-ui;margin:0}
     main{margin:12vh auto;padding:24px;max-width:410px}
     header{color:#426851;letter-spacing:.09em;text-transform:uppercase;font-size:12px;font-weight:700}
     h1{font:normal 36px Georgia,serif;letter-spacing:-.03em;margin:16px 0}
     p{color:#50584e;margin:0 0 28px}
     a,button{display:inline-block;background:#214b39;padding:12px 20px;color:#fff;font:600 15px system-ui;border:0;border-radius:8px;text-decoration:none;cursor:pointer}
     a:focus-visible,button:focus-visible{outline:3px solid #26694b;outline-offset:4px}
     form{display:inline-block;margin-right:12px}
     .logout{background:transparent;color:#214b39;text-decoration:underline}
     </style></head><body><main><header>Fieldnotes / Local journal</header>
     <h1>${title}</h1>${body}</main></body></html>`);
    }
    const reject = () =>
      render(
        "Sign-in unavailable",
        '<p>Return to the journal and start again.</p><a href="/">Back to sign-in</a>',
        403,
      );
    const redirect = (location) => {
      res.writeHead(303, { location });
      res.end();
    };
    const cookie = (name, value, age = 120) =>
      res.appendHeader(
        "Set-Cookie",
        name +
          "=" +
          value +
          "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" +
          age +
          (tls ? "; Secure" : ""),
      );
    if (req.headers.host !== host) return reject();
    const cookies = Object.fromEntries(
      (req.headers.cookie ?? "").split("; ").map((pair) => pair.split("=")),
    );
    const get = req.method === "GET";
    const submit = req.method === "POST" && req.headers.origin === origin;
    try {
      const url = new URL(req.url, origin);
      if (url.origin !== origin) return reject();
      if (get && url.pathname === "/")
        return render(
          "Open your journal",
          "<p>Sign in with your agent account to save and revisit your work.</p>" +
            signInLink,
        );
      if (get && url.pathname === "/auth/agent/start") {
        const { location, transaction } = await auth.start();
        const id = randomUUID();
        flows.delete(cookies.flow);
        flows.set(id, transaction);
        cookie("flow", id, 600);
        return redirect(location);
      }
      if (get && url.pathname === pathname) {
        const tx = flows.get(cookies.flow);
        flows.delete(cookies.flow);
        cookie("flow", "", 0);
        const identity = await auth.finish(url, tx);
        const account = resolveAccount.get(
          identity.issuer,
          identity.subject,
          inviteOnly ? 0 : 1,
        );
        sessions.delete(cookies.journal);
        cookie("journal", "", 0);
        if (!account.approved) return redirect("/pending");
        const id = randomUUID();
        sessions.set(id, { account: account.id, expires: Date.now() + 120000 });
        cookie("journal", id);
        return redirect("/workspace");
      }
      if (get && url.pathname === "/pending")
        return render(
          "Invitation required",
          '<p data-agent-session="pending">This journal requires approval from the website owner.</p><a href="/">Back to sign-in</a>',
          403,
        );
      const session = sessions.get(cookies.journal);
      if (!session || session.expires <= Date.now()) return reject();
      if (submit && url.pathname === "/logout") {
        sessions.delete(cookies.journal);
        cookie("journal", "", 0);
        return redirect("/");
      }
      const account = accountById.get(session.account);
      if (url.pathname !== "/workspace" || !account?.approved) return reject();
      if (submit) {
        save.run(session.account);
        return redirect("/workspace");
      }
      if (get)
        return render(
          "Agent journal",
          '<p data-agent-session="active">Saved revisions: ' +
            account.revisions +
            '</p><form method="post"><button>Save revision</button></form><form method="post" action="/logout"><button class="logout">Sign out</button></form>',
        );
      return reject();
    } catch {
      return reject();
    }
  };
  const server = tls ? createSecureServer(tls, handle) : createServer(handle);
  server.once("close", () => {
    clearInterval(sweep);
    db.close();
  });
  return server;
}
