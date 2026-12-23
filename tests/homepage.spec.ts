import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
async function layout(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
    page.url(),
  ).toBeLessThanOrEqual(0);
}
async function accessible(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    page.url(),
  ).toEqual([]);
}

for (const width of [320, 1280]) {
  test(
    "Separate hosted and local setup at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 840 });
      await page.goto("/docs#shared");
      const shared = page.locator("#shared");
      const headings = shared.getByRole("heading", { level: 3 });
      await expect(headings).toHaveText([
        "Hosted pilot",
        "Local development",
        "Start each website",
      ]);
      const hosted = shared.locator("h3 + p").first();
      await expect(hosted).toContainText("AGENT_PILOT_ORIGIN");
      await expect(hosted).toContainText("AGENT_PILOT_ISSUER");
      await expect(hosted).not.toContainText("issuer:dev");
      await expect(shared.locator("pre code")).toHaveText([
        "npm run issuer:dev",
        "npm run site:serve -- '<client-id>'",
      ]);
      const website = page.locator("#website");
      await expect(website.locator("#browser-handoff")).toHaveText(
        "Return control to the agent",
      );
      for (const value of [
        "/auth/agent/start",
        "/workspace",
        'data-agent-session="active"',
        "/pending",
        'data-agent-session="pending"',
      ])
        await expect(website).toContainText(value);
      await layout(page);
      await accessible(page);
    },
  );
}

for (const width of [320, 375, 768, 1024, 1440]) {
  test("Public pages at " + width + "px", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const home = await page.goto("/");
    expect(home?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "Give AI agents their own login.",
    );
    await layout(page);
    await accessible(page);
    await button(page, "Show Atlas website IDs").click();
    await expect(button(page, "Show Atlas identity")).toBeVisible();
    const ids = await page.locator(".back code").allTextContents();
    expect(new Set(ids).size).toBe(2);
    for (const question of await page.locator("summary").all()) {
      await question.click();
      await expect(question.locator("..")).toHaveAttribute("open", "");
    }
    await layout(page);
    await accessible(page);
    await link(page, "Try a sign-in").click();
    await expect(page).toHaveURL(/\/playground$/);
    await layout(page);
    await accessible(page);
    for (const [index, name] of ["Margin", "Fieldnotes"].entries()) {
      await button(page, name).click();
      await button(page, "Continue with Agent").click();
      const disclosure = page.getByRole("complementary", {
        name: "What the website sees",
      });
      await expect(disclosure).toContainText("Not shared");
      await expect(disclosure).not.toContainText(ids[index]!);
      await layout(page);
      await button(page, "Allow preview").click();
      await expect(disclosure.locator("code")).toHaveText(ids[index]!);
      if (name === "Margin") {
        await button(page, "Save book").click();
        await expect(page.getByText("Saved to your list")).toBeVisible();
      } else {
        await expect(
          page.getByRole("heading", { name: "Invitation required" }),
        ).toBeVisible();
        await expect(button(page, "Save book")).toHaveCount(0);
      }
      await layout(page);
    }
    await link(page, "Run a real sign-in locally").click();
    await expect(page.locator("#examples h2")).toBeInViewport();
    await layout(page);
    const examples = page.getByRole("checkbox", {
      name: "Include demo actions",
    });
    await expect(examples).not.toBeChecked();
    await examples.check();
    await layout(page);
    await accessible(page);
    expect(errors).toEqual([]);
  });
}
test("The playground cancels, switches sites, reopens a list and resets without authentication", async ({
  page,
  context,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (
      r.method() !== "GET" ||
      /^\/(api|auth)\//.test(new URL(r.url()).pathname)
    )
      calls.push(r.method());
  });
  await page.goto("/playground");
  const cookies = await context.cookies();
  const press = async (name: string) => button(page, name).press("Enter");
  await press("Continue with Agent");
  await expect(page.locator("aside code")).toHaveCount(0);
  await press("Cancel");
  await expect(button(page, "Continue with Agent")).toBeFocused();
  await expect(page.locator("aside code")).toHaveCount(0);
  await press("Continue with Agent");
  await press("Fieldnotes");
  await expect(button(page, "Allow preview")).toHaveCount(0);
  await expect(page.locator("aside code")).toHaveCount(0);
  await press("Margin");
  const visit = async () => {
    await press("Continue with Agent");
    await press("Allow preview");
  };
  await visit();
  await press("Save book");
  await press("Sign out");
  await expect(page.locator("aside code")).toHaveCount(0);
  await expect(page.getByText("Saved to your list")).toHaveCount(0);
  await press("Fieldnotes");
  await visit();
  await expect(page.getByText("Saved to your list")).toHaveCount(0);
  await press("Return to sign-in");
  await press("Margin");
  await visit();
  await expect(page.getByText("Saved to your list")).toBeVisible();
  await press("Reset");
  await visit();
  await expect(button(page, "Save book")).toBeVisible();
  expect(calls).toEqual([]);
  expect(await context.cookies()).toEqual(cookies);
});

test("Homepage keyboard navigation and role-specific setup prompts", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(link(page, "Skip to content")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#content$/);
  await page.keyboard.press("Tab");
  await expect(link(page, "Add to your app")).toBeFocused();
  for (const [role, expected] of [
    ["For my agent", "docs/runtime.md"],
    ["For my app", "docs/websites.md"],
  ] as const) {
    await button(page, role).click();
    await button(page, "Copy prompt").click();
    await expect(button(page, "Copied")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      expected,
    );
  }
});

for (const width of [360, 1280]) {
  test(
    "SDK installation commands and examples at " + width + "px",
    async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/docs#sdk");
      const group = page.getByRole("group", { name: "Choose a package" });
      const pack = page.locator(".package-setup");
      for (const [name, build, install, example] of [
        [
          "Node.js",
          "sdk:pack",
          "agent-identity-0.1.0.tgz",
          "connectLocal(clientId)",
        ],
        [
          "Python",
          "sdk:servers -- python",
          "agent_identity-0.1.0-py3-none-any.whl",
          "AgentClient(client_id)",
        ],
        [
          "Java",
          "sdk:servers -- java",
          "<artifactId>agent-identity</artifactId>",
          "AgentClient.connectLocal",
        ],
        ["React", "sdk:pack", "agent-react-0.1.0.tgz", "<ContinueWithAgent />"],
      ] as const) {
        const choice = group.getByRole("radio", { name, exact: true });
        if (name === "Node.js") await choice.focus();
        else await page.keyboard.press("ArrowRight");
        await expect(choice).toBeChecked();
        await expect(choice).toBeFocused();
        await button(page, "Copy build command").click();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          "npm run " + build,
        );
        await button(page, "Copy installation").click();
        const copied = await page.evaluate(() =>
          navigator.clipboard.readText(),
        );
        expect(copied).toContain(install);
        await expect(pack.locator(".host-command code").nth(1)).toHaveText(
          copied,
        );
        await pack.locator("summary").click();
        await expect(pack.locator("details code").first()).toContainText(
          example,
        );
        await layout(page);
        await choice.focus();
      }
    },
  );
}
test("Developers can copy each project skill from the SDK guide", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs");
  await link(page, "SDK and skills").click();
  await expect(page.locator("#sdk h2")).toBeInViewport();
  await expect(page.locator("#sdk .package-setup pre code").nth(0)).toHaveText(
    "npm run sdk:pack",
  );
  await expect(page.locator("#sdk .package-setup pre code").nth(1)).toHaveText(
    "npm install --ignore-scripts /workspaces/Agent/.local/sdk/agent-identity-0.1.0.tgz",
  );
  const choices = page.getByRole("group", { name: "Choose a workflow" });
  const copy = button(page, "Copy skill command");
  for (const [role, name] of [
    ["Build a website", "integrate-agent-login"],
    ["Pair a runtime", "pair-agent-runtime"],
    ["Sign in", "sign-in-as-agent"],
  ] as const) {
    const choice = choices.getByRole("radio", { name: role, exact: true });
    if (role === "Build a website") await choice.focus();
    else await page.keyboard.press("ArrowRight");
    await expect(choice).toBeFocused();
    await expect(choice).toBeChecked();
    const command =
      "node /workspaces/Agent/scripts/setup-website.mjs --install-skill " +
      name;
    await expect(
      page.locator("#sdk .skill-choice:not(.package-setup) .host-command code"),
    ).toHaveText(command);
    await expect(copy).toHaveText("Copy");
    await page.keyboard.press("Tab");
    await expect(copy).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(copy).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      command,
    );
    await page.keyboard.press("Shift+Tab");
  }
});

test("Codex setup copies only the selected command using the keyboard", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs");
  await link(page, "Connect Codex").click();
  await expect(page.locator("#codex h2")).toBeInViewport();
  const toggle = page.getByRole("checkbox", { name: "Include demo actions" });
  const copy = button(page, "Copy setup command");
  const base = "npm run --silent python:codex";
  for (const [examples, text] of [
    [false, base],
    [true, base + " -- --examples"],
  ] as const) {
    await toggle.focus();
    if (examples) await page.keyboard.press("Space");
    await expect(toggle).toBeChecked({ checked: examples });
    await expect(page.locator("#tools-summary")).toContainText(
      examples ? "Six tools. Codex can also check saved counts" : "Three tools",
    );
    await expect(page.locator("#codex pre code")).toHaveText(text);
    await expect(copy).toHaveText("Copy");
    await page.keyboard.press("Tab");
    await expect(copy).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(copy).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      text,
    );
  }
});

test("Blocked clipboard leaves a selectable setup command", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await page.goto("/docs#codex");
  await button(page, "Copy setup command").click();
  await expect(page.locator("#codex [role=status]")).toHaveText(
    "Select the command above and copy it manually.",
  );
  await expect(page.locator("#codex pre code")).toHaveText(
    "npm run --silent python:codex",
  );
  await page.getByRole("checkbox", { name: "Include demo actions" }).check();
  await expect(page.locator("#codex [role=status]")).toHaveCount(0);
});

test("Public navigation reaches the console, studio and setup guides", async ({
  page,
}) => {
  await page.goto("/");
  await link(page, "Open console").click();
  await expect(page).toHaveURL(/\/console$/);
  await expect(button(page, "Sign in with passkey")).toBeVisible();
  await link(page, "Agent home").click();
  await link(page, "Add to your app").click();
  await expect(page.getByLabel("Application name")).toBeVisible();
  await link(page, "Setup guide").click();
  await expect(
    page.getByRole("heading", { name: "Setup guide" }),
  ).toBeInViewport();
  await link(page, "Read the local integration guide").click();
  await expect(page.locator("#website h2")).toBeInViewport();
  await link(page, "Pair an agent").first().click();
  await expect(page.locator("#runtime h2")).toBeInViewport();
  await expect(link(page, "website settings")).toHaveAttribute(
    "href",
    "/websites",
  );
  await expect(page.locator("#runtime")).toContainText("View website access");
  await link(page, "Python and MCP").click();
  await expect(page.locator("#python h2")).toBeInViewport();
  const standalone = await page.locator("#next-installer").count();
  if (standalone) {
    await expect(page.locator("#mcp-install code")).toContainText(
      "tar -xzf agent-mcp-0.2.0.tgz",
    );
    await expect(page.locator("#mcp-install code")).toContainText(
      "bash scripts/setup-python.sh",
    );
  }
  await expect(page.locator("#python pre:not(#mcp-install) code")).toHaveText([
    ...(standalone
      ? [
          "packages/python-runtime/.venv/bin/python packages/python-runtime/verify_website.py",
        ]
      : []),
    "npm run python:setup",
    "npm run python:pair",
    "export AGENT_INSTALLATION='<python-installation-id>'",
    "npm run python:visit -- margin '<margin-client-id>'",
    "npm run python:visit -- journal '<fieldnotes-client-id>'",
  ]);
  await link(page, "Manage websites").click();
  await expect(page).toHaveURL(/\/console\?setup=website$/);
  await expect(
    page.getByRole("link", { name: "Add to website" }),
  ).toHaveAttribute("aria-current", "page");
});

test("Exported HTML matches both branded button previews", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-write", "clipboard-read"]);
  await page.goto("/integrate");
  const example = await context.newPage();
  await page.bringToFront();
  for (const theme of ["Dark", "Light"]) {
    await button(page, theme).click();
    const start = button(page, "Continue with Agent");
    const mark = await start.locator("path").getAttribute("d");
    await button(page, "Copy code").click();
    await expect(button(page, "Copied")).toBeVisible();
    const html = await page.evaluate(() => navigator.clipboard.readText());
    await example.setContent(html);
    const entry = link(example, "Continue with Agent");
    await expect(entry).toHaveAttribute("href", "/auth/agent/start");
    await expect(entry.locator("path")).toHaveAttribute("d", mark!);
    for (const property of ["color", "background-color", "border-radius"]) {
      await expect(entry).toHaveCSS(
        property,
        await start.evaluate(
          (el, key) => getComputedStyle(el).getPropertyValue(key),
          property,
        ),
      );
    }
  }
});
