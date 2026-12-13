const personal = document.querySelector("#personal");
const signup = document.querySelector("#signup");
const message = document.querySelector("#message");
const nameInput = document.querySelector("#name");
const personalButton = document.querySelector("#signin");
function showCreate(create) {
  personal.hidden = create;
  signup.hidden = !create;
  message.textContent = "";
  (create ? nameInput : personalButton).focus();
}
document
  .querySelector("#new")
  .addEventListener("click", () => showCreate(true));
document
  .querySelector("#back")
  .addEventListener("click", () => showCreate(false));

async function request(action, payload) {
  const response = await fetch("/auth/passkey/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function authenticate(mode) {
  const active = mode === "create" ? signup : personal;
  const buttons = active.querySelectorAll("button");
  buttons.forEach((button) => (button.disabled = true));
  const agent = document.querySelector("#agent");
  if (agent) agent.inert = true;
  active.setAttribute("aria-busy", "true");
  message.textContent = "Waiting for your passkey…";
  try {
    const optionsJSON = await request("start", { mode, name: nameInput.value });
    const credential =
      mode === "create"
        ? await SimpleWebAuthnBrowser.startRegistration({ optionsJSON })
        : await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON });
    const result = await request("finish", credential);
    if (result.signedIn) location.replace("/workspace");
  } catch (error) {
    message.textContent =
      error.name === "NotAllowedError"
        ? "Passkey sign-in was cancelled or timed out. Try again."
        : error.name === "Error"
          ? error.message
          : "Passkey unavailable. Check this browser and try again.";
  } finally {
    buttons.forEach((button) => (button.disabled = false));
    if (agent) agent.inert = false;
    active.removeAttribute("aria-busy");
  }
}
personalButton.addEventListener("click", () => authenticate("login"));
signup.addEventListener("submit", (event) => {
  event.preventDefault();
  void authenticate("create");
});
