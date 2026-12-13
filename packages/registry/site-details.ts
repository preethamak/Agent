import { developmentCallback } from "@agent/registry/callback";

export type SiteDetails = {
  name: string;
  callback: string;
  origin: string;
  sector: string;
  environment: "development";
};

export type SiteInput = { name: unknown; callback: unknown };
export type RegistrationResult =
  | { ok: true; site: SiteDetails }
  | { ok: false; field: keyof SiteInput; message: string };

export function validateSite({
  name,
  callback,
}: SiteInput): RegistrationResult {
  const label = typeof name === "string" ? name.normalize("NFC").trim() : "";
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} .&'_-]{0,47}$/u.test(label)) {
    return {
      ok: false,
      field: "name",
      message:
        "Enter an application name of up to 48 characters, starting with a letter or number.",
    };
  }
  const target = developmentCallback(callback);
  if (!target) {
    return {
      ok: false,
      field: "callback",
      message:
        "Use a local HTTP callback on 127.0.0.4 through 127.0.0.99 with a port from 1024 to 65535 and a simple path, or use the Margin example.",
    };
  }
  return {
    ok: true,
    site: { name: label, ...target, environment: "development" },
  };
}
