import { readFile } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { chromium, expect } from "@playwright/test";
import { openRuntime, registeredCallback } from "../packages/runtime/local.mjs";

const origin = "https://agent-pilot.abscissa.dev";
const directory = process.env.AGENT_READER_HOME;
let phase = "configuration";
let browser;
try {
  if (
    process.env.AGENT_HOSTED_PILOT !== "1" ||
    !directory ||
    !isAbsolute(directory) ||
    process.env.AGENT_PILOT_ORIGIN !== "https://agent-wine-ten-57.vercel.app" ||
    process.env.AGENT_PILOT_ISSUER !== "https://agent-issuer.vercel.app" ||
    process.env.AGENT_TEST_HTTPS === "1"
  )
    throw Error();
  phase = "single-site pairing";
  const { installation, sites } = JSON.parse(
    await readFile(join(directory, "test.json"), "utf8"),
  );
  if (!Array.isArray(sites) || sites.length !== 1) throw Error();
  const [site] = sites;
  phase = "registered callback";
  if ((await registeredCallback(site)) !== origin + "/auth/agent/callback")
    throw Error();
  const runtime = await openRuntime(installation, directory);
  console.log("Verified single-site callback and local pairing files");
  if (process.argv[2] !== "--preflight") {
    if (process.argv[2] !== "--run") throw Error();
    phase = "launch";
    browser = await chromium.launch();
    let report;
    for (const visit of [0, 1]) {
      const context = await browser.newContext({
        viewport: { width: visit ? 375 : 1280, height: 840 },
      });
      const tab = await context.newPage();
      tab.setDefaultTimeout(15000);
      phase = "visit " + (visit + 1) + " sign-in";
      await tab.goto(origin + "/");
      expect(await runtime.signIn(tab, site)).toBe("signed_in");
      phase = "reading list before change";
      const count = tab.getByRole("status");
      await expect(count).toHaveText(visit + " saved");
      if (!visit) {
        const save = tab.getByRole("button", { name: /^Save / }).first();
        report = (await save.getAttribute("aria-label"))
          .trim()
          .replace(/^Save /, "");
        if (!report) throw Error();
        phase = "save";
        await save.click();
      } else {
        phase = "return and remove matching report";
        await tab
          .getByRole("button", { name: "Remove " + report, exact: true })
          .click();
      }
      await expect(count).toHaveText(1 - visit + " saved");
      phase = "sign-out";
      await tab.getByRole("button", { name: "Sign out" }).click();
      await expect(tab).toHaveURL(origin + "/");
      await tab.goto(origin + "/workspace");
      await expect(tab).toHaveURL(origin + "/account");
      await expect(tab.locator("[data-agent-session]")).toHaveCount(0);
      await context.close();
      console.log(
        visit
          ? "Return, matching removal and logout passed"
          : "Save and logout passed",
      );
    }
  }
} catch {
  // Browser errors can include one-time callback parameters.
  console.error("Pilot check failed at " + phase);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
