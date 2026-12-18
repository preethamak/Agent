import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  createTestIssuer,
  developmentClient,
  issuer,
} from "../apps/issuer/fixture.mjs";
import { createJournal } from "../examples/journal.mjs";

export async function serveExample(
  registry,
  id,
  directory,
  inviteOnly = false,
) {
  const client = await developmentClient(registry, id);
  const siteUrl = new URL(client.redirect_uris[0]);
  if (siteUrl.hostname === "margin.localhost")
    throw new Error("Use the Margin launcher for this application.");
  const servers = [];
  async function bind(server, url) {
    servers.push(server);
    server.listen(Number(url.port), url.hostname);
    await once(server, "listening");
  }
  async function stop() {
    for (const server of servers.reverse()) {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await bind(createTestIssuer([client], registry), new URL(issuer));
    const journal = await createJournal({
      issuer,
      client,
      filename: join(directory, id + ".sqlite"),
      inviteOnly,
    });
    await bind(journal, siteUrl);
    return { origin: siteUrl.origin, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}
