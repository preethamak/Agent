// The normal example runs Node. The integration suite can replace only its OIDC client.
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { connectLocal } from "@agent/identity/local";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContinueWithAgent } from "@agent/react";
import { journalServer } from "./journal.mjs";
import { listenLocal } from "../scripts/listen-local.mjs";

try {
  const id = process.argv[2];
  const engine =
    process.env.AGENT_TEST_DB === "1"
      ? (process.env.AGENT_WEBSITE_SDK ?? "node")
      : "node";
  const auth =
    engine === "node"
      ? await connectLocal(id)
      : await (await import("./native.mjs")).nativeClient(id, engine);
  const signInLink = renderToStaticMarkup(createElement(ContinueWithAgent));
  const directory = join(
    process.env.AGENT_TEST_DB === "1"
      ? process.env.AGENT_TEST_HOME
      : resolve(".local"),
    "journals",
  );
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, id + ".sqlite");
  const server = journalServer({
    auth,
    callback: auth.callback,
    filename,
    signInLink,
  });
  await listenLocal(server, new URL(auth.callback).origin);
} catch {
  console.error(
    "Cannot start the local journal. Check the registration and local issuer.",
  );
  process.send?.({ ready: false });
  process.exitCode = 1;
}
