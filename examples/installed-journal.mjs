// A website that uses only the installed npm package and its own server code.
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { connectLocal } from "@agent/identity/local";
import { journalServer } from "./journal.mjs";
import { listenLocal } from "../scripts/listen-local.mjs";

try {
  const id = process.argv[2];
  const auth = await connectLocal(id);
  const directory = join(
    process.env.AGENT_TEST_DB === "1"
      ? process.env.AGENT_TEST_HOME
      : resolve(".local"),
    "journals",
  );
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, id + ".sqlite");
  const server = journalServer({ auth, callback: auth.callback, filename });
  await listenLocal(server, new URL(auth.callback).origin);
} catch {
  console.error(
    "Cannot start the local journal. Check the registration and local issuer.",
  );
  process.send?.({ ready: false });
  process.exitCode = 1;
}
