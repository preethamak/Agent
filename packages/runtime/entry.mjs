// Only the verified origin may provide an entry. A redirect or ambiguous
// button should end discovery, never trigger a search on another origin.
export async function findAgentEntry(page, origin) {
  const root = origin + "/";
  const start = page.url();
  const paths = ["/", "/account", "/login"];
  if (!paths.some((path) => start === origin + path)) return null;
  const link = page.getByRole("link", {
    name: "Continue with Agent",
    exact: true,
  });
  for (const url of start === root
    ? paths.map((path) => origin + path)
    : [start]) {
    if (url !== start) await page.goto(url);
    if (page.url() !== url) return null;
    if (url !== root) {
      try {
        await link.first().waitFor({ state: "visible", timeout: 3000 });
      } catch (error) {
        if (error.name !== "TimeoutError" || page.url() !== url) throw error;
        continue;
      }
    }
    const count = await link.count();
    if (!count) continue;
    if (
      count !== 1 ||
      !(await link.isVisible()) ||
      (await link.getAttribute("href")) !== "/auth/agent/start" ||
      page.url() !== url
    )
      return null;
    return link;
  }
  return null;
}
