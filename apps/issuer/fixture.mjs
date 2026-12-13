// Local integration issuer. There is deliberately no public listener or reusable key.
import Provider from "oidc-provider";
import {
  createHmac,
  generateKeyPairSync,
  randomBytes,
  verify,
} from "node:crypto";
import { createServer } from "node:http";

export const issuer = "http://127.0.0.1:4310";

export function createTestIssuer(clients, installations) {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const salt = randomBytes(32);
  const pending = new Map();
  const op = new Provider(issuer, {
    clients,
    jwks: {
      keys: [
        {
          ...privateKey.export({ format: "jwk" }),
          use: "sig",
          alg: "RS256",
          kid: "test-only",
        },
      ],
    },
    cookies: { keys: [randomBytes(32).toString("hex")] },
    features: { devInteractions: { enabled: false } },
    interactions: { url: (_ctx, interaction) => "/confirm/" + interaction.uid },
    ttl: {
      Interaction: 90,
      Grant: 300,
      Session: 300,
      AccessToken: 120,
      IdToken: 120,
      AuthorizationCode: 60,
    },
    responseTypes: ["code"],
    scopes: ["openid"],
    subjectTypes: ["pairwise"],
    pairwiseIdentifier: (_ctx, id, client) =>
      createHmac("sha256", salt)
        .update(JSON.stringify([client.clientId, id]))
        .digest("hex"),
    claims: { openid: ["sub", "actor_type"] },
    findAccount: async (_ctx, id) => ({
      accountId: id,
      claims: async () => ({ sub: id, actor_type: "agent" }),
    }),
  });
  const serve = op.callback();
  return createServer(async (req, res) => {
    const refuse = () => {
      res.writeHead(403, { "Cache-Control": "no-store" });
      res.end("Sign-in unavailable");
    };
    if (req.headers.host !== new URL(issuer).host) return refuse();
    if (!req.url.startsWith("/confirm/")) return serve(req, res);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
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
      if (req.method === "GET") {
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
        pending.set(uid, { payload, expires: challenge.expires });
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(
          '<!doctype html><html lang="en"><title>Agent confirmation</title><h1>Waiting for your agent</h1><output>' +
            payload +
            "</output></html>",
        );
      }
      const item = pending.get(uid);
      if (req.method !== "POST" || !item || item.expires <= Date.now())
        return refuse();
      pending.delete(uid);
      let body = "";
      for await (const part of req) {
        body += part;
        if (body.length > 2048) return refuse();
      }
      const { installation, signature } = JSON.parse(body);
      const entry = installations.get(installation);
      if (
        !entry?.active ||
        !entry.sites.has(params.client_id) ||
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
  });
}
