// Two isolated, loopback-only relying parties. No application state is shared.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { connect } from "@agent/identity";
export async function siteFixture(issuer, app) {
  let beforeExchange;
  const callback = app.redirect_uris[0];
  const { origin, host } = new URL(callback);
  const auth = await connect({
    issuer,
    id: app.client_id,
    secret: app.client_secret,
    callback,
    testOnly: true,
  });
  const flows = new Map(),
    sessions = new Map(),
    accounts = new Map();
  const server = createServer(async (req, res) => {
    const fail = () => {
      res.writeHead(403);
      res.end("No agent session");
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    const redirect = (location) => {
      res.writeHead(303, { location });
      res.end();
    };
    const setCookie = (name, value) =>
      res.setHeader(
        "Set-Cookie",
        name + "=" + value + "; HttpOnly; Path=/; SameSite=Lax; Max-Age=120",
      );
    if (req.headers.host !== host) return fail();
    const cookies = Object.fromEntries(
      (req.headers.cookie || "").split("; ").map((pair) => pair.split("=")),
    );
    try {
      const url = new URL(req.url, origin);
      if (url.pathname === "/")
        return res.end('<a href="/auth/agent/start">Continue with Agent</a>');
      if (url.pathname === "/auth/agent/start") {
        const { transaction, location } = await auth.start();
        const key = randomUUID();
        flows.set(key, transaction);
        setCookie("flow", key);
        return redirect(location);
      }
      if (url.pathname === "/callback") {
        const tx = flows.get(cookies.flow);
        flows.delete(cookies.flow);
        const wait = beforeExchange;
        beforeExchange = undefined;
        if (wait) await wait();
        const identity = await auth.finish(url, tx);
        const key = JSON.stringify([identity.issuer, identity.subject]);
        if (!accounts.has(key))
          accounts.set(key, {
            id: randomUUID(),
            subject: identity.subject,
            updates: 0,
          });
        const sid = randomUUID();
        sessions.set(sid, {
          account: accounts.get(key),
          expires: Date.now() + 120000,
        });
        setCookie("site", sid);
        return redirect("/workspace");
      }
      const session = sessions.get(cookies.site);
      if (!session || session.expires <= Date.now()) return fail();
      const { account } = session;
      if (
        url.pathname === "/workspace" &&
        req.method === "POST" &&
        req.headers.origin === origin
      ) {
        account.updates++;
        return redirect("/workspace");
      }
      if (url.pathname === "/workspace" && req.method === "GET")
        return res.end(
          '<h1 data-agent-session="active">Agent workspace</h1><p>Saved revisions: ' +
            account.updates +
            '</p><form method="post"><button>Save revision</button></form>',
        );
      return fail();
    } catch (e) {
      console.error("Site:", e.name, e.code, e.cause?.code);
      return fail();
    }
  });
  return {
    server,
    accounts,
    onNextExchange(fn) {
      beforeExchange = fn;
    },
  };
}
