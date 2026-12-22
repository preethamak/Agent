import { SiteStore } from "@agent/registry/sites";
import { validId } from "@agent/registry/proof";
import { developmentIssuer } from "@agent/identity/development";
import Provider from "oidc-provider";
import { generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { createServer } from "node:http";
import { idTokenSeconds } from "./signing.mjs";

export { developmentIssuer as issuer };

// One local run gets one server-side secret. The console only exports public metadata.
export async function developmentClient(registry, id) {
  const site = await new SiteStore(registry).active(id);
  if (!site || site.provisioned) throw new Error("Website unavailable.");
  return {
    client_id: id,
    client_secret: randomBytes(32).toString("hex"),
    redirect_uris: [site.callback],
    subject_type: "pairwise",
    token_endpoint_auth_method: "client_secret_post",
  };
}

// Only the pinned console in the window we opened can return a proof.
// Keep the challenge out of URLs, history and referrers.
function browserBridge() {
  const link = document.querySelector("a.setup");
  const origin = new URL(link.href).origin;
  const payload = document.querySelector("output").textContent;
  const status = document.querySelector("#status");
  let popup;
  const button = document.querySelector("#browser");
  button.onclick = () => {
    if (popup && !popup.closed) {
      popup.focus();
      return;
    }
    popup = window.open(link.href, "_blank", "popup,width=520,height=740");
    status.textContent = popup
      ? "Approve in the Agent ID window, then return here."
      : "Allow pop-ups and try again.";
  };
  window.addEventListener("message", async (event) => {
    if (!popup || event.source !== popup || event.origin !== origin) return;
    if (event.data === "agent-ready-v1") {
      popup.postMessage({ type: "agent-request-v1", payload }, origin);
      return;
    }
    // Mint a short-lived proof only when the owner acts. Never transfer
    // an interaction cookie or accept a URL from the popup.
    if (event.data === "agent-approve-v2") {
      const sender = popup;
      try {
        const res = await fetch(location.pathname, {
          headers: { "X-Agent-Approval": "1" },
          cache: "no-store",
          redirect: "error",
        });
        if (!res.ok) throw Error();
        const fresh = await res.json();
        if (sender === popup)
          sender.postMessage(
            { type: "agent-challenge-v2", payload: fresh.payload },
            origin,
          );
      } catch {
        sender.postMessage({ type: "agent-challenge-v2" }, origin);
        status.textContent =
          "Request unavailable. Start a fresh sign-in from the website.";
      }
      return;
    }
    if (event.data === "agent-cancel-v1") {
      popup = null;
      status.textContent = "Cancelled. No sign-in was completed.";
      return;
    }
    const { type, installation, signature } = event.data || {};
    if (
      type !== "agent-proof-v1" ||
      !/^[a-f0-9-]{36}$/.test(installation) ||
      !/^[A-Za-z0-9_-]{86}$/.test(signature)
    )
      return;
    popup = null;
    const form = document.createElement("form");
    form.method = "post";
    const input = document.createElement("input");
    input.name = "proof";
    input.value = JSON.stringify({ installation, signature });
    input.type = "hidden";
    form.append(input);
    document.body.append(form);
    form.submit();
  });
  setTimeout(() => {
    button.disabled = true;
    status.textContent =
      "This request expired. Return to the website and start a new sign-in.";
  }, 600000);
}

export function waitingPage(redirect, payload, issuer, nonce) {
  const destination = new URL(redirect);
  const consoleOrigin =
    issuer === "https://agent-issuer.vercel.app"
      ? "https://agent-wine-ten-57.vercel.app"
      : issuer === "https://127.0.0.1:4310"
        ? "https://localhost:3210"
        : null;
  const setup =
    consoleOrigin && destination.protocol === "https:" && !destination.port
      ? consoleOrigin +
        "/console?visit=" +
        encodeURIComponent(destination.hostname)
      : null;
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Agent confirmation</title>
  <style>
    body { margin:0; background:#fafafa; color:#171717; font:16px/1.6 system-ui,sans-serif }
    main { margin:8vh auto 0; max-width:26rem; padding:24px }
    strong { display:flex; align-items:center; gap:9px; font-size:15px }
    h1 { margin:38px 0 0; font-size:clamp(26px,5vw,32px); letter-spacing:-.04em; line-height:1.2 }
    p { color:#424242; overflow-wrap:anywhere }
    a { color:#1c412e; font-weight:600; display:inline-block; margin-top:12px; text-underline-offset:4px }
    section { padding:18px 0; margin:22px 0 0; border-block:1px solid #dcdce0 }
    section p { margin:6px 0; font-size:15px }
    .setup { color:white; background:#25232e; border-radius:8px; padding:10px 16px; text-decoration:none }
    button:focus-visible,a:focus-visible { outline:3px solid #6850da; outline-offset:4px }
  </style>
</head><body>
  <main>
    <strong><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M2.5 19 11 4q1-2 2 0l8.5 15M7.5 19l4.5-8 4.5 8M3 19h4m10 0h4"/></svg>Continue with Agent</strong>
    <h1>${setup && nonce ? "Sign in to " + destination.hostname : "Waiting for your agent"}</h1>
    <p>${setup && nonce ? "Sign in to Agent ID, then review access. You have up to 10 minutes." : "An approved agent needs to confirm this sign-in to <b>" + destination.host + "</b> within 60 seconds."}</p>
    ${setup && nonce ? '<button class="setup" style="cursor:pointer;font:inherit;border:0" id="browser">Continue in this browser</button><p id="status" role="status">Choose an agent and approve access. No installation required.</p>' : ""}
    <section>
      <strong>Using a paired connector?</strong>
      <p>Your agent signs in from its own browser. If you’ve already paired it, ask it to start a fresh visit to ${destination.hostname}.</p>
      ${
        setup
          ? `<p>For unattended access, connect your runtime separately.</p>
      <a class="setup" style="background:none;color:#1c412e;padding:0;text-decoration:underline" rel="noreferrer" href="${setup}">Set up your agent</a>`
          : ""
      }
    </section>
    <a href="${destination.origin}/">Return to ${destination.hostname}</a>
    <output hidden>${payload}</output>
    ${setup && nonce ? `<script nonce="${nonce}">(${browserBridge.toString()})()</script>` : ""}
  </main>
</body></html>`;
}

// One-off examples keep their ephemeral signing keys and approvals together.
function exampleApprovals() {
  const pending = new Map();
  const bindings = new Map();
  return {
    remember(uid, entry) {
      pending.set(uid, entry);
      setTimeout(() => {
        if (pending.get(uid) === entry) pending.delete(uid);
      }, 60000).unref();
    },
    take(uid) {
      const entry = pending.get(uid);
      pending.delete(uid);
      return entry;
    },
    bind(grant, installation) {
      bindings.set(grant, installation);
      setTimeout(() => bindings.delete(grant), 300000).unref();
    },
    installation: (grant) => bindings.get(grant),
  };
}

export function createTestIssuer(clients, registry) {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key = {
    ...privateKey.export({ format: "jwk" }),
    use: "sig",
    alg: "RS256",
  };
  return createServer(issuerHandler(clients, registry, [key]));
}

export function issuerHandler(
  clients,
  registry,
  keys,
  storage,
  issuer = developmentIssuer,
) {
  const sites = new SiteStore(registry);
  async function activeClient(app) {
    if (!app) return false;
    if (!validId(app.client_id)) return true; // Fixed integration fixtures.
    const site = await sites.active(app.client_id);
    return (
      site?.callback === app.redirect_uris[0] &&
      (!site.domain || issuer.startsWith("https://")) &&
      site.provisioned ===
        (app.token_endpoint_auth_method === "private_key_jwt")
    );
  }
  const sectors = new Map(
    clients.map((c) => [
      c.client_id,
      validId(c.client_id) ? new URL(c.redirect_uris[0]).hostname : c.client_id,
    ]),
  );
  const approvals = storage ?? exampleApprovals();
  const op = new Provider(issuer, {
    clients,
    jwks: { keys },
    ...(storage ? { adapter: storage.adapter, clockTolerance: 0 } : {}),
    cookies: { keys: [storage?.cookieKey ?? randomBytes(32).toString("hex")] },
    features: {
      devInteractions: { enabled: false },
      ...(storage
        ? { externalSigningSupport: { enabled: true, ack: "experimental-01" } }
        : {}),
    },
    interactions: { url: (_ctx, interaction) => "/confirm/" + interaction.uid },
    ttl: {
      Interaction: 600,
      Grant: 300,
      Session: 300,
      AccessToken: 120,
      IdToken: idTokenSeconds,
      AuthorizationCode: 60,
    },
    responseTypes: ["code"],
    scopes: ["openid"],
    subjectTypes: ["pairwise"],
    pairwiseIdentifier: (_ctx, id, client) =>
      registry.subject(id, sectors.get(client.clientId)),
    claims: { openid: ["sub", "actor_type"] },
    findAccount: async (ctx, id, source) => {
      // Check again when the site exchanges its code, even if the browser
      // interaction completed before the owner rotated or revoked a key.
      if (source || ctx.oidc.route === "token") {
        if (
          !(await activeClient(
            clients.find((c) => c.client_id === ctx.oidc.client.clientId),
          ))
        )
          return undefined;
        const installation = await approvals.installation(source?.grantId);
        if (!installation) return undefined;
        const current = await registry.installation(
          installation,
          ctx.oidc.client.clientId,
        );
        if (current?.agent !== id) return undefined;
      }
      return {
        accountId: id,
        claims: async () => ({ sub: id, actor_type: "agent" }),
      };
    },
  });
  const secure = issuer.startsWith("https://");
  if (secure) op.proxy = true;
  const serve = op.callback();
  return async (req, res) => {
    const refuse = () => {
      res.statusCode = 403;
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end(
        "Sign-in unavailable. Close this tab and start again from the website. Use only one sign-in window at a time.",
      );
    };
    if (req.headers.host !== new URL(issuer).host) return refuse();
    if (secure) {
      req.headers["x-forwarded-proto"] = "https";
      req.headers["x-forwarded-host"] = new URL(issuer).host;
    }
    // The connector consults its pinned issuer, never a callback supplied by the browser.
    if (req.method === "GET" && req.url.startsWith("/development/clients/")) {
      const id = req.url.slice("/development/clients/".length);
      const app = clients.find((c) => c.client_id === id);
      if (!app || !validId(id)) return refuse();
      try {
        if (!(await activeClient(app))) return refuse();
        res.writeHead(200, {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        });
        return res.end(JSON.stringify({ id, callback: app.redirect_uris[0] }));
      } catch {
        return refuse();
      }
    }
    if (!req.url.startsWith("/confirm/")) return serve(req, res);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    try {
      const { uid, params, prompt } = await op.interactionDetails(req, res);
      const app = clients.find((c) => c.client_id === params.client_id);
      if (
        !app ||
        req.url !== "/confirm/" + uid ||
        prompt.name !== "login" ||
        params.scope !== "openid" ||
        app.redirect_uris[0] !== params.redirect_uri
      )
        return refuse();
      if (!(await activeClient(app))) return refuse();
      if (req.method === "GET") {
        if (
          req.headers["x-agent-approval"] !== undefined &&
          (req.headers["x-agent-approval"] !== "1" ||
            req.headers["sec-fetch-site"] !== "same-origin")
        )
          return refuse();
        const challenge = {
          issuer,
          uid,
          site: params.client_id,
          redirect: params.redirect_uri,
          scope: "openid",
          nonce: randomBytes(24).toString("hex"),
          expires: Date.now() + 60000,
        };
        const payload = Buffer.from(JSON.stringify(challenge)).toString(
          "base64url",
        );
        await approvals.remember(uid, { payload, expires: challenge.expires });
        if (req.headers["x-agent-approval"] === "1") {
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ payload }));
        }
        const nonce = randomBytes(18).toString("base64");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'; connect-src 'self'; script-src 'nonce-" +
            nonce +
            "'",
        );
        return res.end(
          waitingPage(params.redirect_uri, payload, issuer, nonce),
        );
      }
      if (req.method !== "POST") return refuse();
      if (
        req.headers["content-type"]?.startsWith(
          "application/x-www-form-urlencoded",
        )
      ) {
        if (req.headers.origin !== issuer) return refuse();
      }
      const item = await approvals.take(uid);
      if (!item || item.expires <= Date.now()) return refuse();
      let body = "";
      for await (const part of req) {
        body += part;
        if (body.length > 2048) return refuse();
      }
      const { installation, signature } = JSON.parse(
        req.headers["content-type"]?.startsWith(
          "application/x-www-form-urlencoded",
        )
          ? new URLSearchParams(body).get("proof")
          : body,
      );
      const entry = await registry.installation(installation, params.client_id);
      if (
        !entry ||
        item.expires <= Date.now() ||
        !verify(
          null,
          Buffer.from(item.payload),
          entry.publicKey,
          Buffer.from(signature, "base64url"),
        )
      )
        return refuse();
      const grant = new op.Grant({
        accountId: entry.agent,
        clientId: params.client_id,
      });
      grant.addOIDCScope("openid");
      const grantId = await grant.save();
      await approvals.bind(grantId, installation);
      await op.interactionFinished(
        req,
        res,
        {
          login: { accountId: entry.agent, remember: false },
          consent: { grantId },
        },
        { mergeWithLastSubmission: false },
      );
    } catch (error) {
      console.error("Fixture interaction:", error.name, error.code);
      if (!res.headersSent) refuse();
      else res.end();
    }
  };
}
