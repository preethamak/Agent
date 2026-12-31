import { request } from "@playwright/test";

// Use a separate, in-memory cookie jar. Never copy the issuer's storage or
// follow redirects when checking the website's own session.
export async function verifyLogout(tab, origin) {
  const workspace = origin + "/workspace";
  const cookies = await tab.context().cookies(workspace);
  if (!cookies.length) return false;
  async function savedStatus() {
    const probe = await request.newContext({
      storageState: { cookies, origins: [] },
      timeout: 8000,
    });
    try {
      return (await probe.get(workspace, { maxRedirects: 0 })).status();
    } finally {
      await probe.dispose();
    }
  }
  if ((await savedStatus()) !== 200) return false;
  await tab.getByRole("button", { name: "Sign out", exact: true }).click();
  return (
    tab.url() === origin + "/" &&
    (await tab.request.get(workspace, { maxRedirects: 0 })).status() === 403 &&
    (await savedStatus()) === 403
  );
}
