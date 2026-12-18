// Trust only the short-lived certificate generated for this isolated test.
export function browserOptions() {
  const pin = process.env.AGENT_TEST_TLS_PIN;
  if (
    process.env.AGENT_TEST_HTTPS === "1" &&
    process.env.AGENT_TEST_SOCKET &&
    /^[A-Za-z0-9+/]{43}=$/.test(pin ?? "")
  )
    return { args: ["--ignore-certificate-errors-spki-list=" + pin] };
  return {};
}
