"use client";
import { useEffect, useState } from "react";
import type { Agent } from "@agent/registry";
import { manageRuntime, proveBrowser } from "./runtime-actions";
import { saveAgent } from "./actions";
import { AgentMark } from "./agent-mark";
type Target = { id: string; sector: string; visitor?: string };

type RequestData = { issuer: string; payload: string; expires: number };
function decode(payload: string) {
  if (typeof payload !== "string" || !/^[\w-]{1,4096}$/.test(payload))
    throw Error("invalid");
  return JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
}
function freshChallenge(request: RequestData) {
  const source = window.opener;
  if (!source || source.closed) throw Error("expired");
  const original = decode(request.payload);
  return new Promise<RequestData>((resolve, reject) => {
    const timer = window.setTimeout(expire, 15000);
    function clear() {
      window.clearTimeout(timer);
      window.removeEventListener("message", receive);
    }
    function expire() {
      clear();
      reject(Error("expired"));
    }
    function receive(e: MessageEvent) {
      if (
        e.source !== source ||
        e.origin !== request.issuer ||
        e.data?.type !== "agent-challenge-v2"
      )
        return;
      try {
        const payload = e.data.payload;
        const c = decode(payload);
        if (
          !["uid", "issuer", "site", "redirect", "scope"].every(
            (k) => c[k] === original[k],
          ) ||
          !Number.isSafeInteger(c.expires) ||
          c.expires <= Date.now() ||
          c.nonce === original.nonce
        )
          return expire();
        clear();
        resolve({ issuer: request.issuer, payload, expires: c.expires });
      } catch {
        expire();
      }
    }
    window.addEventListener("message", receive);
    source.postMessage("agent-approve-v2", request.issuer);
  });
}
export function useBrowserRequest(target?: Target) {
  const [request, set] = useState<RequestData | null>(null);
  const id = target?.id,
    host = target?.sector;
  useEffect(() => {
    const local = location.origin === "https://localhost:3210";
    const issuer = local
      ? "https://127.0.0.1:4310"
      : "https://agent-issuer.vercel.app";
    const source = window.opener;
    if (
      !source ||
      !id ||
      (!local && location.origin !== "https://agent-wine-ten-57.vercel.app")
    )
      return;
    function receive(e: MessageEvent) {
      if (
        e.source !== source ||
        e.origin !== issuer ||
        e.data?.type !== "agent-request-v1"
      )
        return;
      try {
        const { payload } = e.data;
        const c = decode(payload);
        if (
          c.issuer !== issuer ||
          c.scope !== "openid" ||
          c.site !== id ||
          new URL(c.redirect).origin !== "https://" + host ||
          !Number.isSafeInteger(c.expires)
        )
          return;
        set({ issuer, payload, expires: c.expires });
      } catch {
        return;
      }
    }
    window.addEventListener("message", receive);
    source.postMessage("agent-ready-v1", issuer);
    return () => window.removeEventListener("message", receive);
  }, [id, host]);
  return request;
}
type Device = { id: string; key: CryptoKey };
async function storage(
  name: string,
  value?: Device,
): Promise<Device | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("agent-browser-v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("keys", value ? "readwrite" : "readonly"),
        store = tx.objectStore("keys");
      const r = value ? store.put(value, name) : store.get(name);
      tx.oncomplete = () => resolve(value ?? r.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
const base64 = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));
async function sign(key: CryptoKey, text: string) {
  return base64(
    await crypto.subtle.sign("Ed25519", key, new TextEncoder().encode(text)),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
async function device(workspace: string, agent: string, t: Target) {
  const name = [workspace, agent, t.id, t.visitor].join("/");
  const stored = await storage(name);
  if (stored) {
    const { panel } = await manageRuntime(workspace, agent, { action: "list" });
    if (!panel?.enabled) throw Error();
    if (
      panel.active.some(
        (i) =>
          i.id === stored.id && i.sites.length === 1 && i.sites[0] === t.id,
      )
    )
      return stored;
    throw Error("revoked");
  }
  const pair = (await crypto.subtle.generateKey("Ed25519", false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const pem =
    "-----BEGIN PUBLIC KEY-----\n" +
    base64(await crypto.subtle.exportKey("spki", pair.publicKey)) +
    "\n-----END PUBLIC KEY-----\n";
  const label = "Browser sign-in";
  const { panel } = await manageRuntime(
    workspace,
    agent,
    t.visitor
      ? { action: "visit", id: t.id, version: t.visitor, label }
      : { action: "add", label, sites: [t.id] },
  );
  const p = panel?.pending;
  if (!p) throw Error();
  try {
    if (
      p.agent !== agent ||
      p.sites.length !== 1 ||
      p.sites[0] !== t.id ||
      p.replaces
    )
      throw Error();
    const proof = await sign(
      pair.privateKey,
      JSON.stringify([
        "agent.local.enroll.v1",
        p.id,
        p.installation,
        p.agent,
        p.replaces,
        p.sites,
        p.label,
        p.expires,
        pem,
      ]),
    );
    const result = await proveBrowser(workspace, agent, p.id, pem, proof);
    if (!result) throw Error();
    const record = { key: pair.privateKey, id: p.installation };
    try {
      await storage(name, record);
    } catch {
      await manageRuntime(workspace, agent, {
        action: "revoke",
        id: record.id,
      });
      throw Error();
    }
    return record;
  } catch (error) {
    await manageRuntime(workspace, agent, { action: "cancel", id: p.id });
    throw error;
  }
}
export function BrowserConsent({
  target,
  request,
  agents,
  workspace,
}: {
  target: Target;
  request: RequestData;
  agents: Agent[];
  workspace: string;
}) {
  const issuer = request.issuer;
  const [choice, choose] = useState(
    agents.length === 1 && agents[0].enabled ? agents[0].id : "",
  );
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function approve() {
    lock(true);
    try {
      const fresh = await freshChallenge(request);
      let id = choice;
      if (!agents.length) {
        const data = new FormData();
        data.set("action", "create");
        data.set("workspace", workspace);
        data.set("name", "My agent");
        const created = await saveAgent(data);
        if (!created.id) throw Error();
        id = created.id;
      }
      if (!id) throw Error();
      const d = await device(workspace, id, target);
      const signature = await sign(d.key, fresh.payload);
      if (Date.now() >= fresh.expires) throw Error("expired");
      window.opener.postMessage(
        { type: "agent-proof-v1", installation: d.id, signature },
        issuer,
      );
      window.close();
    } catch (e) {
      fail(
        e instanceof Error && e.message === "expired"
          ? "This request expired or was replaced. Close this window and start a new sign-in from the website."
          : e instanceof Error && e.message === "revoked"
            ? "This browser’s access was revoked. Review access in your dashboard."
            : "Could not authorize this browser. Check browser storage and pending requests in your dashboard.",
      );
    }
  }
  return (
    <main
      style={{
        maxWidth: 440,
        margin: "8vh auto",
        padding: 24,
        lineHeight: 1.55,
        overflowWrap: "anywhere",
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <AgentMark /> Agent ID
      </div>
      <h1 style={{ fontSize: 26, fontWeight: 600, margin: "26px 0 12px" }}>
        Sign in to {target.sector}
      </h1>
      <p>
        This website receives a unique agent identity. Your personal account
        stays separate. This browser will remember the connection until you
        revoke it or clear its storage.
      </p>
      {agents.length ? (
        <label style={{ display: "block", margin: "20px 0" }}>
          Agent
          <select
            style={{
              display: "block",
              width: "100%",
              padding: 12,
              border: "1px solid #bbb",
              borderRadius: 8,
            }}
            value={choice}
            disabled={busy}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Choose an agent</option>
            {agents.map((a) => (
              <option key={a.id} disabled={!a.enabled} value={a.id}>
                {a.name} · {a.id.slice(0, 8)}
                {!a.enabled ? " (suspended)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p style={{ margin: "18px 0" }}>
          Approving creates “My agent” in your workspace.
        </p>
      )}
      <button
        className="op-submit"
        disabled={busy || (!!agents.length && !choice)}
        onClick={approve}
      >
        {busy && !error ? "Connecting…" : "Approve and continue"}
      </button>
      {error && <p role="alert">{error}</p>}
      <button
        className="op-other"
        disabled={busy && !error}
        onClick={() => {
          window.opener.postMessage("agent-cancel-v1", issuer);
          window.close();
        }}
      >
        Cancel
      </button>
    </main>
  );
}
