import { developmentCallback, partnerCallback } from "@agent/registry/callback";
import { createPrivateKey, generateKeyPairSync, sign } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import {
  validId,
  supportedSites,
  proofBytes,
  fingerprint,
} from "@agent/registry/proof";

import {
  configuredPilot,
  developmentIssuer,
} from "@agent/identity/development";
const pilot = configuredPilot();
const stateRoot = resolve(".local/installations");
async function submit(body, test) {
  const port = test ? 3210 : 3000;
  const origin = pilot?.consoleOrigin ?? "http://127.0.0.1:" + port;
  const res = await fetch(origin + "/api/enrollment", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok)
    throw new Error(
      "Request unavailable. Check the code or start a new request.",
    );
  return res.json();
}
export async function pairRuntime(
  id,
  { test = false, directory = stateRoot } = {},
) {
  if (!validId(id)) throw new Error("Enter the request ID from the console.");
  const request = await submit({ action: "describe", id }, test);
  if (
    request.id !== id ||
    !validId(request.agent) ||
    !validId(request.installation) ||
    !Array.isArray(request.sites) ||
    !request.sites.length ||
    !request.sites.every(
      (site) => supportedSites.includes(site) || validId(site),
    ) ||
    !(Date.parse(request.expires) > Date.now())
  )
    throw new Error("Invalid pairing request.");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const signature = sign(null, proofBytes(request, pem), privateKey).toString(
    "base64url",
  );
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const home = join(directory, request.installation);
  await mkdir(home, { mode: 0o700 });
  await writeFile(
    join(home, "identity.pem"),
    privateKey.export({ type: "pkcs8", format: "pem" }),
    { flag: "wx", mode: 0o600 },
  );
  const proof = await submit(
    { action: "prove", id, publicKey: pem, signature },
    test,
  );
  if (proof.status !== "pending" || proof.fingerprint !== fingerprint(pem))
    throw new Error("Unexpected enrollment result.");
  return {
    installation: request.installation,
    sites: request.sites,
    fingerprint: fingerprint(pem),
  };
}

// Resolve an exact host through the configured console, never the supplied host.
export async function discoverWebsite(host) {
  if (
    !pilot ||
    typeof host !== "string" ||
    !partnerCallback("https://" + host + "/auth/agent/callback")
  )
    return null;
  const response = await fetch(
    pilot.consoleOrigin + "/api/visitors?host=" + host,
    { redirect: "error", signal: AbortSignal.timeout(5000) },
  );
  if (!response.ok) return null;
  const data = await response.json();
  return data.host === host && validId(data.id) ? data.id : null;
}
const clients = new Map([
  ["board", "http://127.0.0.2:4311"],
  ["notes", "http://127.0.0.3:4312"],
]);
const issuer = pilot?.issuer ?? developmentIssuer;
export async function registeredCallback(site) {
  const preset = clients.get(site);
  if (preset) return pilot ? null : preset + "/callback";
  if (!validId(site)) return null;
  const response = await fetch(issuer + "/development/clients/" + site, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const data = await response.json();
  if (data.id !== site) return null;
  return (
    developmentCallback(data.callback)?.callback ??
    (pilot ? partnerCallback(data.callback)?.callback : null)
  );
}
export async function openRuntime(installation, directory = stateRoot) {
  if (!validId(installation)) throw new Error("Invalid installation");
  const key = createPrivateKey(
    await readFile(join(directory, installation, "identity.pem")),
  );
  if (key.asymmetricKeyType !== "ed25519")
    throw new Error("Unsupported runtime key");
  return {
    async signIn(page, site) {
      let expected;
      if (pilot && !validId(site)) {
        expected = "https://" + site;
        site = await discoverWebsite(site);
        if (!site) return "unavailable";
      }
      const callback = await registeredCallback(site);
      if (!callback) return "unavailable";
      const origin = new URL(callback).origin;
      if (expected && expected !== origin) return "unavailable";
      if (
        !origin ||
        !["/", "/account", "/login"].some(
          (path) => page.url() === origin + path,
        )
      )
        throw new Error("Open a supported site in the runtime browser first.");
      await page
        .getByRole("link", { name: "Continue with Agent", exact: true })
        .click();
      const target = new URL(page.url());
      if (
        target.origin !== issuer ||
        target.search ||
        target.hash ||
        !target.pathname.startsWith("/confirm/")
      )
        throw new Error("Unexpected issuer");
      const payload = await page
        .locator("output")
        .textContent({ timeout: 3000 });
      if (payload.length > 4096) throw new Error("Invalid request");
      const request = JSON.parse(Buffer.from(payload, "base64url").toString());
      if (
        request.issuer !== issuer ||
        request.site !== site ||
        request.redirect !== callback ||
        request.scope !== "openid" ||
        typeof request.uid !== "string" ||
        target.pathname !== "/confirm/" + request.uid ||
        !Number.isSafeInteger(request.expires) ||
        request.expires <= Date.now() ||
        request.expires > Date.now() + 65000 ||
        !/^[a-f0-9]{48}$/.test(request.nonce)
      )
        throw new Error("Unexpected sign-in context");
      const signature = sign(null, Buffer.from(payload), key).toString(
        "base64url",
      );
      const proof = await page.context().request.post(target.href, {
        data: { installation, signature },
        maxRedirects: 0,
      });
      if (proof.status() === 403) return "denied";
      if (![302, 303].includes(proof.status()) || !proof.headers().location)
        throw new Error("Missing issuer response");
      const resume = new URL(proof.headers().location, issuer);
      if (resume.origin !== issuer)
        throw new Error("Unexpected issuer response");
      await page.goto(resume.href);
      if (
        page.url() === origin + "/pending" &&
        (await page.locator('[data-agent-session="pending"]').isVisible())
      )
        return "pending";
      // Relying parties choose their own authenticated landing path. Only the
      // exact verified origin and explicit authenticated marker are trusted.
      if (new URL(page.url()).origin !== origin)
        throw new Error("Site sign-in failed");
      try {
        await page
          .locator('[data-agent-session="active"]')
          .waitFor({ state: "visible", timeout: 3000 });
      } catch {
        throw new Error("Site sign-in failed");
      }
      if (new URL(page.url()).origin !== origin)
        throw new Error("Site sign-in failed");
      return "signed_in";
    },
  };
}
