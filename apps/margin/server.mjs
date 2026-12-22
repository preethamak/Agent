import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { connect } from "@agent/identity";
import { marginCallback } from "@agent/identity/development";
import { beginPasskey, finishPasskey } from "./passkeys.mjs";
import { ephemeralStore } from "./ephemeral.mjs";
import { Shelf } from "./shelf.mjs";
import { loginView, shelfView, errorView } from "./views.mjs";

const callback = new URL(marginCallback);
const assets = new Map(
  [
    ["/screen.css", ["text/css", new URL("./screen.css", import.meta.url)]],
    ["/login.js", ["text/javascript", new URL("./login.js", import.meta.url)]],
    [
      "/passkeys.js",
      [
        "text/javascript",
        new URL(
          "../dist/bundle/index.umd.min.js",
          import.meta.resolve("@simplewebauthn/browser"),
        ),
      ],
    ],
  ].map(([path, [type, file]]) => [path, { type, body: readFileSync(file) }]),
);

async function body(req, format) {
  if (req.headers["content-type"]?.split(";")[0] !== format)
    throw new Error("Invalid form");
  const chunks = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    if (length > 32768) throw new Error("Request too large");
    chunks.push(part);
  }
  return Buffer.concat(chunks).toString();
}

export function marginServer({ filename, client, origin = callback.origin }) {
  const site = new URL(origin);
  if (client && origin !== callback.origin)
    throw new Error("Registered origin required");
  const db = new Shelf(filename);
  const sessions = ephemeralStore(15 * 60);
  const attempts = ephemeralStore(600);
  const offers = ephemeralStore(120);
  const cancelOffers = (person) =>
    offers.discard((offer) => offer.person === person);
  const secure = site.protocol === "https:";
  const prefix = (secure ? "__Host-" : "") + "margin_";
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    function send(status, value, type = "text/html") {
      res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
      res.end(value);
    }
    const redirect = (location) => {
      res.writeHead(303, { location });
      res.end();
    };
    const fail = (status = 403) => send(status, errorView(status));
    const json = (status, data) =>
      send(status, JSON.stringify(data), "application/json");
    if (req.headers.host !== site.host) return fail();
    const cookies = Object.fromEntries(
      (req.headers.cookie ?? "").split(/; */).map((pair) => pair.split("=")),
    );
    const sid = cookies[prefix + "session"],
      ticket = cookies[prefix + "attempt"];
    const account = sessions.read(sid);
    function setCookie(name, value, seconds) {
      res.appendHeader(
        "Set-Cookie",
        prefix +
          name +
          "=" +
          value +
          "; Max-Age=" +
          seconds +
          "; HttpOnly; SameSite=Lax; Path=/" +
          (secure ? "; Secure" : ""),
      );
    }
    function begin(value) {
      attempts.read(ticket, true);
      const ttl = value.mode === "agent" ? attempts.seconds : 120;
      setCookie("attempt", attempts.put(value, ttl), ttl);
    }
    function consume() {
      setCookie("attempt", "", 0);
      return attempts.read(ticket, true);
    }
    function signIn(person) {
      sessions.read(sid, true);
      setCookie("session", sessions.put(person), sessions.seconds);
    }
    const get = req.method === "GET";
    const post = req.method === "POST";
    if (
      post &&
      (req.headers.origin !== origin ||
        req.headers["sec-fetch-site"] !== "same-origin")
    )
      return fail();
    try {
      const url = new URL(req.url, origin);
      const path = url.pathname;
      if (url.origin !== origin) return fail();
      const asset = assets.get(path);
      if (get && asset) return send(200, asset.body, asset.type);
      if (get && path === "/")
        return account
          ? redirect("/workspace")
          : send(200, loginView(Boolean(client)));
      if (post && path === "/logout") {
        sessions.read(sid, true);
        consume();
        setCookie("session", "", 0);
        return redirect("/");
      }
      if (account) {
        // Keep a personal session intact if another tab starts an agent login.
        if (path.startsWith("/auth/")) return fail(409);
        if (get && path === "/workspace")
          return send(
            200,
            shelfView(account, db.books(account.id), {
              filter: url.searchParams.get("filter"),
              link: db.linkFor(account.id),
            }),
          );
        if (post && path === "/account-link") {
          const form = new URLSearchParams(
            await body(req, "application/x-www-form-urlencoded"),
          );
          if (sessions.read(sid) !== account) return fail();
          const action = form.get("action");
          const link = db.linkFor(account.id);
          const show = (options, status = 200) =>
            send(
              status,
              shelfView(account, db.books(account.id), { link, ...options }),
            );
          if (
            action === "unlink" &&
            link &&
            db.unlink(account.id, form.get("link"))
          )
            return redirect("/workspace");
          if (link) return fail(409);
          if (
            account.kind === "human" &&
            (action === "offer" || action === "cancel")
          ) {
            cancelOffers(account.id);
            if (action === "cancel") return redirect("/workspace");
            const offer = offers.put({
              person: account.id,
              active: sessions.active(sid),
            });
            return show({ offer });
          }
          if (account.kind === "agent" && action === "accept") {
            const invite = offers.read(form.get("code")?.trim(), true);
            if (
              !invite ||
              !invite.active() ||
              !db.link(invite.person, account.id)
            )
              return show({ linkError: true }, 400);
            cancelOffers(invite.person);
            return redirect("/workspace");
          }
          return fail();
        }
        if (post && (path === "/books" || path === "/books/status")) {
          const form = new URLSearchParams(
            await body(req, "application/x-www-form-urlencoded"),
          );
          if (path === "/books") {
            const title = form.get("title")?.normalize("NFC").trim();
            if (!title || title.length > 120 || /[\p{Cc}\p{Cf}]/u.test(title))
              return send(
                400,
                shelfView(account, db.books(account.id), {
                  link: db.linkFor(account.id),
                  error: "Enter a title of up to 120 characters.",
                }),
              );
            db.add(account.id, title);
          } else {
            const id = Number(form.get("id")),
              state = form.get("finished");
            if (
              !Number.isSafeInteger(id) ||
              !["yes", "no"].includes(state) ||
              !db.mark(account.id, id, state === "yes")
            )
              return fail(404);
            const filter = form.get("filter");
            if (filter === "unread" || filter === "finished")
              return redirect("/workspace?filter=" + filter);
          }
          return redirect("/workspace");
        }
        return fail(404);
      }
      if (post && path === "/auth/passkey/start") {
        const result = await beginPasskey(
          site.hostname,
          JSON.parse(await body(req, "application/json")),
        );
        if (!result)
          return json(400, {
            error: "Choose a display name starting with a letter or number.",
          });
        begin(result.attempt);
        return json(200, result.options);
      }
      if (post && path === "/auth/passkey/finish") {
        const attempt = consume();
        if (!attempt || attempt.mode === "agent")
          return json(400, {
            error: "This sign-in expired. Please try again.",
          });
        const person = await finishPasskey(
          db,
          origin,
          attempt,
          JSON.parse(await body(req, "application/json")),
        );
        if (!person)
          return json(403, {
            error: "We could not verify that passkey. Please try again.",
          });
        signIn(person);
        return json(200, { signedIn: true });
      }
      if (get && path === "/auth/agent/start") {
        if (!client) return fail(503);
        // Discovery happens only on an explicit agent login. Passkeys and the
        // library remain usable even when the identity provider is offline.
        const auth = await connect({
          ...client,
          callback: marginCallback,
          testOnly: true,
        });
        const { transaction, location } = await auth.start();
        begin({ mode: "agent", auth, transaction });
        return redirect(location);
      }
      if (get && path === callback.pathname) {
        const attempt = consume();
        if (attempt?.mode !== "agent") return fail();
        const identity = await attempt.auth.finish(url, attempt.transaction);
        signIn(db.resolveAgent(identity));
        return redirect("/workspace");
      }
      return fail();
    } catch {
      if (!res.headersSent) {
        if (req.url.startsWith("/auth/passkey/"))
          return json(400, {
            error: "The passkey could not be verified. Please try again.",
          });
        return fail(req.url === "/auth/agent/start" ? 503 : 403);
      }
      res.end();
    }
  });
  server.once("close", () => {
    offers.close();
    attempts.close();
    sessions.close();
    db.close();
  });
  return server;
}
