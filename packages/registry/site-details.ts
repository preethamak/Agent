import { developmentCallback, partnerCallback } from "@agent/registry/callback";

export type SiteDetails = {
  name: string;
  callback: string;
  origin: string;
  sector: string;
  environment: "development" | "partner";
};

// Local fixtures may pair before provisioning. HTTPS sites require both proofs.
export function canPairWebsite(site: {
  disabled: boolean;
  provisioned: boolean;
  environment: SiteDetails["environment"];
  domain?: { verified: boolean };
}) {
  return (
    !site.disabled &&
    (site.environment === "development" ||
      (site.domain?.verified === true && site.provisioned))
  );
}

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
  const partner = partnerCallback(callback);
  if (partner)
    return {
      ok: true,
      site: { name: label, ...partner, environment: "partner" },
    };
  const target = developmentCallback(callback);
  if (!target) {
    return {
      ok: false,
      field: "callback",
      message:
        "Use https://your-host/auth/agent/callback or a local HTTP callback on 127.0.0.4 through 127.0.0.99 with a port from 1024 to 65535.",
    };
  }
  return {
    ok: true,
    site: { name: label, ...target, environment: "development" },
  };
}
