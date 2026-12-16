import { expect, type Page, type CDPSession } from "@playwright/test";

// A user-verifying, discoverable test authenticator. The browser performs the
// ordinary WebAuthn calls and the server verifies the signed response.
export async function addTestPasskey(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  return newDevice(session, "internal");
}
export async function newDevice(
  session: CDPSession,
  transport: "usb" | "internal",
) {
  const { authenticatorId } = await session.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport,
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  return {
    session,
    presence: (enabled: boolean) =>
      session.send("WebAuthn.setAutomaticPresenceSimulation", {
        authenticatorId,
        enabled,
      }),
  };
}
export async function createOperator(page: Page, displayName = "Avery") {
  const device = await addTestPasskey(page);
  await page.goto("/console");
  await page.getByRole("button", { name: "Create operator account" }).click();
  await page.getByLabel("Display name").fill(displayName);
  await page.getByRole("button", { name: "Create passkey" }).click();
  await expect(
    page.getByRole("heading", { name: "Agents", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Agents · Agent");
  return device;
}
