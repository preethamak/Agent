// Keep local test trust scoped to the isolated, short-lived Worker pair.
export function pilotEnv() {
  if (process.env.AGENT_TEST_HTTPS !== "1") return {};
  if (!process.env.AGENT_TEST_SOCKET || !process.env.AGENT_TEST_TLS_PIN)
    throw new Error("An isolated HTTPS rehearsal is required");
  return {
    AGENT_PILOT_ORIGIN: "https://localhost:3210",
    AGENT_PILOT_ISSUER: "https://127.0.0.1:4310",
  };
}

export function testTrust() {
  if (!pilotEnv().AGENT_PILOT_ISSUER) return {};
  const cert = process.env.AGENT_TEST_SOCKET + "/tls.crt";
  return {
    SSL_CERT_FILE: cert,
    NODE_EXTRA_CA_CERTS: cert,
    AGENT_TEST_TLS_PIN: process.env.AGENT_TEST_TLS_PIN,
  };
}
