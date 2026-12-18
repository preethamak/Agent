// Loaded only by the Node pilot entry point.
// Do not attach this to the SDK, MCP subprocesses, browser or runtime clients.
import { channel } from "node:diagnostics_channel";
import { settings } from "./doppler.mjs";
import { report, parseDsn } from "./sentry.mjs";

const stage = process.env.SENTRY_ENVIRONMENT;
const secret = process.env.MONITORING_DOPPLER_TOKEN;
delete process.env.MONITORING_DOPPLER_TOKEN;
let config;
if (secret) {
  try {
    config = await settings({ DOPPLER_TOKEN: secret, GITHUB_SHA: process.env.GITHUB_SHA }, stage);
  } catch {
    // Monitoring cannot be a prerequisite for a user to sign in.
    console.warn("Issuer monitoring disabled. Check the Doppler project, config and service token.");
  }
} else if (parseDsn(process.env.SENTRY_DSN)) {
  config = {
    SENTRY_DSN: process.env.SENTRY_DSN,
    SENTRY_ENVIRONMENT: stage,
    SENTRY_RELEASE: process.env.SENTRY_RELEASE,
  };
}

if (config && ["development", "staging", "production"].includes(stage)) {
  channel("http.server.response.finish").subscribe(({ response }) => {
    // The diagnostics subscriber must never throw and receives no secret data
    // as arguments to report(). Do not inspect OIDC query strings or headers.
    const status = response?.statusCode;
    if (Number.isInteger(status) && status >= 500 && status < 600) {
      void report(config, "issuer", status);
    }
  });
}
