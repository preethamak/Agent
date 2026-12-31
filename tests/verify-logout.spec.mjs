import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { verifyLogout } from "../scripts/verify-logout.mjs";

for (const mode of ["revoke", "clear only", "redirect", "already expired"]) {
  test("session verification: " + mode, async ({ page }) => {
    let active = mode !== "already expired";
    const server = createServer((req, res) => {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      if (req.url === "/start") {
        res.setHeader("Set-Cookie", "session=test; Path=/; HttpOnly");
        res.end(
          '<form method="post" action="/logout"><button>Sign out</button></form>',
        );
      } else if (req.url === "/logout") {
        signedOut = true;
        if (mode === "revoke") active = false;
        res.writeHead(303, {
          Location: "/",
          "Set-Cookie": "session=; Path=/; Max-Age=0",
        });
        res.end();
      } else if (
        req.url === "/workspace" &&
        active &&
        req.headers.cookie === "session=test"
      ) {
        if (mode === "redirect" && signedOut)
          res.writeHead(302, { Location: "/denied" });
        res.end();
      } else {
        res.writeHead(req.url === "/" ? 200 : 403);
        res.end();
      }
    });
    let signedOut = false;
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const origin = "http://127.0.0.1:" + server.address().port;
      await page.goto(origin + "/start");
      expect(await verifyLogout(page, origin)).toBe(mode === "revoke");
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
}
