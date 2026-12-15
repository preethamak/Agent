import { connect, type AgentClient } from "./client.ts";
import {
  configuredPilot,
  developmentIssuer,
  partnerCallback,
} from "./development.ts";
import { websiteConfig } from "./development-files.mjs";

// The caller chooses the local client once at startup, never from a request.
export async function connectLocal(
  clientId: string,
): Promise<AgentClient & { callback: string }> {
  const { id, callback, privateKey: key } = await websiteConfig(clientId);
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    key.export({ type: "pkcs8", format: "der" }),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const client = await connect({
    issuer: configuredPilot()?.issuer ?? developmentIssuer,
    id,
    privateKey,
    callback,
    testOnly: !partnerCallback(callback),
  });
  return { callback, ...client };
}
