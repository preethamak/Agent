import { checkTxt, type DomainLookup } from "@agent/registry/domain-dns";
import { verifyBinding, websiteJwk } from "@agent/identity/site-key";
import type { PoolClient } from "pg";
import { Registry, RegistryError } from "@agent/registry";
import { lookup } from "@agent/registry/operators";
import { partnerCallback } from "@agent/registry/callback";
import { validId } from "@agent/registry/proof";
import {
  validateSite,
  type SiteInput,
  type SiteDetails,
} from "@agent/registry/site-details";

export type DomainStatus = {
  record: string;
  value: string | null;
  challengeUntil: string | null;
  verifiedUntil: string | null;
  verified: boolean;
};
export type Site = SiteDetails & {
  domain?: DomainStatus;
  visitorVersion?: string;
  visitorStats?: { agents: number; runtimes: number };
  id: string;
  disabled: boolean;
  provisioned: boolean;
};
type Row = {
  visitor_version: string | null;
  dns_token: string | null;
  challenge_until: Date | null;
  verified_until: Date | null;
  verified: boolean;
  id: string;
  name: string;
  callback: string;
  sector: string;
  disabled: boolean;
  provisioned: boolean;
};
const fields =
  "id, name, callback, sector, visitor_version, dns_token, challenge_until, verified_until, coalesce(verified_until>clock_timestamp(),false) AS verified, disabled_at IS NOT NULL AS disabled,client_public_key IS NOT NULL AS provisioned";

function hydrate(row: Row): Site {
  const parsed = validateSite(row);
  if (!parsed.ok || parsed.site.sector !== row.sector)
    throw new RegistryError("Site configuration is unavailable.");
  return {
    ...parsed.site,
    ...(row.visitor_version ? { visitorVersion: row.visitor_version } : {}),
    ...(parsed.site.environment === "partner"
      ? {
          domain: {
            record: "_agent." + row.sector,
            value: row.dns_token
              ? "continue-with-agent=" + row.dns_token
              : null,
            challengeUntil: row.challenge_until?.toISOString() ?? null,
            verifiedUntil: row.verified_until?.toISOString() ?? null,
            verified: row.verified,
          },
        }
      : {}),
    id: row.id,
    disabled: row.disabled,
    provisioned: row.provisioned,
  };
}

export async function workspaceSites(db: PoolClient, workspace: string) {
  const { rows } = await db.query<Row>(
    `SELECT ${fields} FROM development_sites WHERE workspace_id=$1 ORDER BY created_at DESC, id FOR SHARE`,
    [workspace],
  );
  return rows.map(hydrate);
}

export type WebsiteRuntime = {
  site: string;
  agent: string;
  name: string;
  label: string;
  enabled: boolean;
};

async function owner(db: PoolClient, session: string, workspace: string) {
  const actor = await lookup(db, session, true);
  if (!actor || actor.workspace_id !== workspace || actor.role !== "owner")
    throw new RegistryError(
      "Only the current workspace owner can manage websites.",
    );
  return actor;
}

export type SiteCommand =
  | {
      action: "openVisitors" | "closeVisitors";
      id: string;
      version: string | null;
    }
  | { action: "provision"; id: string; proof: string }
  | { action: "verify" | "renew"; id: string }
  | { action: "list" }
  | { action: "register"; input: SiteInput }
  | { action: "disable"; id: string };

export class SiteStore {
  private registry: Registry;
  private resolve: DomainLookup;
  constructor(registry: Registry, resolve: DomainLookup = checkTxt) {
    this.resolve = resolve;
    this.registry = registry;
  }
  async discover(host: unknown, workspace?: string) {
    if (
      typeof host !== "string" ||
      !partnerCallback("https://" + host + "/auth/agent/callback")
    )
      return null;
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<{
        id: string;
        sector: string;
        name: string;
        version: string;
      }>(
        `SELECT id,sector,name,visitor_version AS version FROM active_agent_sites
         WHERE sector=$1 AND starts_with(callback,'https://') AND visitor_version IS NOT NULL
           AND workspace_id IS DISTINCT FROM $2::uuid`,
        [host, workspace ?? null],
      );
      return rows[0] ?? null;
    });
  }

  // Keep runtime names out of issuer, enrollment and integration studio payloads.
  async overview(session: string, workspace: string) {
    return this.registry.transaction(async (db) => {
      await owner(db, session, workspace);
      const sites = await workspaceSites(db, workspace);
      if (!sites.length) return { sites, runtimes: [] as WebsiteRuntime[] };
      const { rows: runtimes } = await db.query<WebsiteRuntime>(
        `SELECT s.id AS site, a.id AS agent, a.name, i.label, a.enabled
         FROM agents a
         JOIN installations i ON i.agent_id=a.id AND i.revoked_at IS NULL
         JOIN development_sites s ON s.workspace_id=a.workspace_id AND s.id::text=ANY(i.sites)
         WHERE a.workspace_id=$1 AND s.disabled_at IS NULL
         ORDER BY a.name, a.id, i.created_at, i.id`,
        [workspace],
      );
      // Count eligible visitors for this opening only. Never send another
      // workspace's names, installation IDs or subjects to the site owner.
      if (sites.some((s) => s.visitorVersion)) {
        const { rows } = await db.query<{
          site: string;
          agents: number;
          runtimes: number;
        }>(
          `
          SELECT s.id AS site, count(DISTINCT i.agent_id)::int AS agents, count(*)::int AS runtimes
          FROM active_agent_sites s
          JOIN installations i ON i.visitor_version=s.visitor_version
            AND i.revoked_at IS NULL AND i.sites=ARRAY[s.id::text]
          JOIN agents a ON a.id=i.agent_id AND a.enabled AND a.workspace_id<>s.workspace_id
          WHERE s.workspace_id=$1 AND s.visitor_version IS NOT NULL AND starts_with(s.callback,'https://')
          GROUP BY s.id`,
          [workspace],
        );
        for (const site of sites) {
          if (!site.visitorVersion) continue;
          const row = rows.find((r) => r.site === site.id);
          site.visitorStats = {
            agents: row?.agents ?? 0,
            runtimes: row?.runtimes ?? 0,
          };
        }
      }
      return { sites, runtimes };
    });
  }

  async manage(session: string, workspace: string, cmd: SiteCommand) {
    // Release database locks while waiting for DNS. Recheck ownership,
    // the original token, expiry and disabled state before accepting proof.
    let token: string | undefined;
    if (cmd?.action === "verify" && validId(cmd.id)) {
      const claim = await this.registry.transaction(async (db) => {
        await owner(db, session, workspace);
        const result = await db.query<{ sector: string; dns_token: string }>(
          `UPDATE development_sites SET dns_checked_at=clock_timestamp()
           WHERE workspace_id=$1 AND id=$2 AND disabled_at IS NULL
           AND challenge_until>clock_timestamp()
           AND (dns_checked_at IS NULL OR dns_checked_at < clock_timestamp()-interval '15 seconds')
           RETURNING sector,dns_token`,
          [workspace, cmd.id],
        );
        return result.rows[0];
      });
      if (!claim)
        throw new RegistryError(
          "Wait 15 seconds between checks. Request a new record if this one expired.",
        );
      token = claim.dns_token;
      const found = await this.resolve(
        "_agent." + claim.sector,
        "continue-with-agent=" + token,
      ).catch(() => {
        throw new RegistryError("DNS is unavailable. Try again in a minute.");
      });
      if (!found)
        throw new RegistryError(
          "No matching TXT record yet. Check the name and value, then allow time for DNS to update.",
        );
    }
    return this.registry.transaction(async (db) => {
      const actor = await owner(db, session, workspace);
      if (cmd?.action === "verify" && token) {
        try {
          const result = await db.query(
            `UPDATE development_sites SET verified_until=clock_timestamp()+interval '30 days',verified_by=$1,dns_token=null,challenge_until=null
             WHERE id=$2 AND workspace_id=$3 AND dns_token=$4 AND disabled_at IS NULL AND challenge_until>clock_timestamp()`,
            [actor.id, cmd.id, workspace, token],
          );
          if (!result.rowCount)
            throw new RegistryError(
              "This claim changed or expired. Reload the website settings.",
            );
        } catch (e) {
          if ((e as { constraint?: string }).constraint === "site_reservations")
            throw new RegistryError(
              "That host is already reserved. Contact its original workspace owner.",
            );
          throw e;
        }
      } else if (cmd?.action === "renew" && validId(cmd.id)) {
        const result = await db.query(
          `UPDATE development_sites SET dns_token=gen_random_uuid(),challenge_until=clock_timestamp()+interval '24 hours'
          WHERE id=$1 AND workspace_id=$2 AND disabled_at IS NULL AND starts_with(callback,'https://')`,
          [cmd.id, workspace],
        );
        if (!result.rowCount) throw new RegistryError("Website unavailable.");
      } else if (cmd?.action === "register" && cmd.input) {
        const checked = validateSite(cmd.input);
        if (!checked.ok) throw new RegistryError(checked.message);
        const { name, sector, callback } = checked.site;
        const partner = checked.site.environment === "partner";
        const result = await db.query(
          `INSERT INTO development_sites(workspace_id,name,sector,callback,created_by,dns_token,challenge_until)
       VALUES ($1,$2,$3,$4,$5,CASE WHEN $6 THEN gen_random_uuid() END,CASE WHEN $6 THEN clock_timestamp()+interval '24 hours' END) ON CONFLICT DO NOTHING`,
          [workspace, name, sector, callback, actor.id, partner],
        );
        if (!result.rowCount)
          throw new RegistryError(
            partner
              ? "This workspace already has a claim for this host."
              : "That host is reserved. Choose another loopback address, even if the port differs.",
          );
      } else if (cmd?.action === "provision" && validId(cmd.id)) {
        const {
          rows: [current],
        } = await db.query<Row>(
          `SELECT ${fields} FROM development_sites WHERE id=$1 AND workspace_id=$2 AND disabled_at IS NULL FOR UPDATE`,
          [cmd.id, workspace],
        );
        if (
          current &&
          current.callback.startsWith("https://") &&
          !current.verified
        )
          throw new RegistryError(
            "Verify the callback host before connecting the website.",
          );
        if (!current || current.provisioned)
          throw new RegistryError(
            "Website unavailable or already connected. Refresh to check its status.",
          );
        const publicKey = await verifyBinding(
          cmd.id,
          hydrate(current).callback,
          cmd.proof,
        );
        if (!publicKey)
          throw new RegistryError(
            "Use the setup code generated for this website and its exact callback.",
          );
        try {
          await db.query(
            "UPDATE development_sites SET client_public_key=$1,bound_by=$2,bound_at=clock_timestamp() WHERE id=$3",
            [publicKey, actor.id, cmd.id],
          );
        } catch (error) {
          if (
            (error as { constraint?: string }).constraint ===
            "development_client_keys"
          )
            throw new RegistryError(
              "This public key is already registered. Use a separate key for each website.",
            );
          throw error;
        }
      } else if (
        (cmd?.action === "openVisitors" || cmd?.action === "closeVisitors") &&
        validId(cmd.id)
      ) {
        const open = cmd.action === "openVisitors";
        if (open ? cmd.version !== null : !validId(cmd.version))
          throw new RegistryError("Reload the website before changing access.");
        const result = await db.query(
          `UPDATE development_sites SET visitor_version=CASE WHEN $1 THEN gen_random_uuid() ELSE NULL END
           WHERE id=$2 AND workspace_id=$3 AND disabled_at IS NULL AND starts_with(callback,'https://')
            AND visitor_version IS NOT DISTINCT FROM $4::uuid
            AND (NOT $1 OR (client_public_key IS NOT NULL AND verified_until>clock_timestamp()))`,
          [open, cmd.id, workspace, cmd.version],
        );
        if (!result.rowCount)
          throw new RegistryError(
            "Website status changed. Reload and check domain and key verification.",
          );
      } else if (cmd?.action === "disable" && validId(cmd.id)) {
        const result = await db.query(
          `UPDATE development_sites SET disabled_at=clock_timestamp(),disabled_by=$1,visitor_version=NULL
          WHERE id=$2 AND workspace_id=$3 AND disabled_at IS NULL`,
          [actor.id, cmd.id, workspace],
        );
        if (!result.rowCount)
          throw new RegistryError(
            "Website unavailable. Refresh and try again.",
          );
        await db.query(
          `DELETE FROM enrollment_requests r USING agents a
        WHERE r.agent_id=a.id AND a.workspace_id=$1 AND $2=ANY(r.sites)`,
          [workspace, cmd.id],
        );
      } else if (cmd?.action !== "list")
        throw new RegistryError("Unknown website action.");
      return workspaceSites(db, workspace);
    });
  }
  // Freeze the issuer client list at startup. Live checks still apply at login and exchange.
  async provisionedClients() {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<Row & { client_public_key: string }>(
        `SELECT ${fields},client_public_key FROM active_agent_sites WHERE client_public_key IS NOT NULL ORDER BY id`,
      );
      return rows.map((row) => ({
        site: hydrate(row),
        key: websiteJwk(row.client_public_key),
      }));
    });
  }
  // For the local issuer process. Never return the operator or workspace.
  async active(id: string) {
    if (!validId(id)) return null;
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<Row>(
        `SELECT ${fields} FROM active_agent_sites WHERE id=$1`,
        [id],
      );
      return rows[0] ? hydrate(rows[0]) : null;
    });
  }
}
