import { workspaceSites, type Site } from "@agent/registry/sites";
import { canPairWebsite } from "@agent/registry/site-details";
import type { PoolClient } from "pg";
import { Registry, RegistryError } from "@agent/registry";
import { lookup } from "@agent/registry/operators";
import {
  fingerprint,
  verifyProof,
  validId,
  supportedSites,
  type Enrollment,
} from "@agent/registry/proof";

export type Installation = {
  id: string;
  label: string;
  sites: string[];
  fingerprint: string;
};
export type Panel = {
  sites: Site[];
  visits: { installation: string; host: string; available: boolean }[];
  active: Installation[];
  pending: (Enrollment & { fingerprint: string | null }) | null;
  enabled: boolean;
};
export type Command =
  | { action: "list" }
  | { action: "add"; label: string; sites: string[] }
  | { action: "visit"; label: string; id: string; version: string }
  | { action: "rotate"; id: string }
  | { action: "removeSite"; id: string; site: string }
  | { action: "revoke"; id: string }
  | { action: "cancel"; id: string }
  | { action: "approve"; id: string; fingerprint: string };
type Stored = Enrollment & { public_key: string | null };
function unavailable(): never {
  throw new RegistryError(
    "Request unavailable or expired. Refresh and try again.",
  );
}
function readSites(values: string[], available: string[]) {
  if (
    !Array.isArray(values) ||
    !values.length ||
    new Set(values).size !== values.length ||
    !values.every((x) => available.includes(x))
  )
    throw new RegistryError("Select at least one supported site.");
  return available.filter((site) => values.includes(site));
}

// Check the current listing at request, rotation and fingerprint approval.
// Never expose the site's workspace, DNS challenges or key to the visitor.
async function visitorSite(
  db: PoolClient,
  workspace: string,
  id: string,
  version: string,
) {
  if (!validId(id) || !validId(version)) unavailable();
  const found = await db.query(
    `SELECT id FROM development_sites WHERE id=$1 AND visitor_version=$2
     AND workspace_id<>$3 AND starts_with(callback,'https://')
     AND disabled_at IS NULL AND verified_until>clock_timestamp()
     AND client_public_key IS NOT NULL FOR SHARE`,
    [id, version, workspace],
  );
  if (!found.rowCount)
    throw new RegistryError("Visitor access changed. Check the website again.");
  return [id];
}

async function request(
  db: PoolClient,
  field: "id" | "agent_id",
  value: string,
) {
  const { rows } = await db.query<Stored>(
    `SELECT r.id,r.installation_id AS installation,r.agent_id AS agent,r.label,r.replaces,r.sites,
 to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS expires,r.public_key
 FROM enrollment_requests r JOIN agents a ON a.id=r.agent_id
 JOIN workspace_members m ON m.workspace_id=a.workspace_id AND m.role='owner' AND m.operator_id=r.owner_id
 WHERE r.${field}=$1 AND a.enabled AND r.expires_at>clock_timestamp() FOR UPDATE OF r`,
    [value],
  );
  return rows[0] ?? null;
}
async function panel(
  db: PoolClient,
  agent: string,
  enabled: boolean,
  sites: Site[],
): Promise<Panel> {
  const { rows } = await db.query<{
    id: string;
    label: string;
    sites: string[];
    public_key: string;
  }>(
    "SELECT id,label,sites,public_key FROM installations WHERE agent_id=$1 AND revoked_at IS NULL ORDER BY created_at",
    [agent],
  );
  const visits = await db.query<Panel["visits"][number]>(
    `SELECT i.id AS installation,d.sector AS host,
       COALESCE(d.visitor_version=i.visitor_version AND d.disabled_at IS NULL AND d.verified_until>clock_timestamp() AND d.client_public_key IS NOT NULL,false) AS available
     FROM (
       SELECT id,sites,visitor_version FROM installations WHERE agent_id=$1 AND revoked_at IS NULL
       UNION ALL SELECT installation_id,sites,visitor_version FROM enrollment_requests WHERE agent_id=$1 AND expires_at>clock_timestamp()
     ) i JOIN development_sites d ON d.id::text=i.sites[1] WHERE i.visitor_version IS NOT NULL`,
    [agent],
  );
  const row = await request(db, "agent_id", agent);
  let pending: Panel["pending"] = null;
  if (row) {
    const { public_key, ...rest } = row;
    pending = {
      ...rest,
      fingerprint: public_key ? fingerprint(public_key) : null,
    };
  }
  return {
    enabled,
    visits: visits.rows,
    sites,
    active: rows.map(({ public_key, ...rest }) => ({
      ...rest,
      fingerprint: fingerprint(public_key),
    })),
    pending,
  };
}
export class EnrollmentStore {
  private registry: Registry;
  constructor(registry: Registry) {
    this.registry = registry;
  }
  // A runtime can supply a public key and prove possession. Only an owner can activate it.
  async describe(id: string) {
    if (!validId(id)) unavailable();
    return this.registry.transaction(async (db) => {
      const row = await request(db, "id", id);
      if (!row || row.public_key) unavailable();
      const { public_key, ...details } = row;
      return details;
    });
  }
  async prove(id: string, pem: string, signature: string) {
    if (!validId(id)) unavailable();
    return this.registry.transaction(async (db) => {
      const row = await request(db, "id", id);
      if (!row || row.public_key || !(await verifyProof(row, pem, signature)))
        unavailable();
      const used = await db.query(
        "SELECT 1 FROM installations WHERE public_key=$1",
        [pem],
      );
      if (used.rowCount) unavailable();
      const saved = await db.query(
        "UPDATE enrollment_requests SET public_key=$2 WHERE id=$1 AND public_key IS NULL AND expires_at>clock_timestamp()",
        [id, pem],
      );
      if (!saved.rowCount) unavailable();
      return { status: "pending", fingerprint: fingerprint(pem) };
    });
  }
  async manage(
    session: string,
    workspace: string,
    agent: string,
    cmd: Command,
  ): Promise<Panel> {
    if (!validId(agent) || !validId(workspace) || !cmd) unavailable();
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, true);
      if (!actor || actor.workspace_id !== workspace || actor.role !== "owner")
        throw new RegistryError(
          "Only the workspace owner can manage installations.",
        );
      const { rows } = await db.query<{ enabled: boolean }>(
        "SELECT enabled FROM agents WHERE id=$1 AND workspace_id=$2 FOR UPDATE",
        [agent, workspace],
      );
      if (!rows.length) unavailable();
      const enabled = rows[0].enabled;
      // Take shared site locks before touching pending requests. Retirement
      // takes the same locks in this order and cancels outstanding requests.
      const websites = (await workspaceSites(db, workspace)).filter(
        (site) => !site.domain || (site.domain.verified && site.provisioned),
      );
      const available = [
        ...supportedSites,
        ...websites.filter(canPairWebsite).map((s) => s.id),
      ];
      const audit = async (id: string, action: string) =>
        db.query(
          "INSERT INTO installation_events(agent_id,operator_id,installation_id,action) VALUES ($1,$2,$3,$4)",
          [agent, actor.id, id, action],
        );
      const revoke = async (id: string) => {
        const result = await db.query(
          "UPDATE installations SET revoked_at=clock_timestamp() WHERE id=$1 AND agent_id=$2 AND revoked_at IS NULL",
          [id, agent],
        );
        if (!result.rowCount) unavailable();
        await audit(id, "revoked");
      };
      await db.query(
        "DELETE FROM enrollment_requests WHERE agent_id=$1 AND expires_at<=clock_timestamp()",
        [agent],
      );
      if (cmd.action === "list") return panel(db, agent, enabled, websites);
      if (cmd.action !== "add" && !validId(cmd.id)) unavailable();
      if (cmd.action === "removeSite") {
        if (typeof cmd.site !== "string" || !cmd.site || cmd.site.length > 128)
          unavailable();
        const result = await db.query(
          `UPDATE installations SET sites=array_remove(sites,$3::text)
          WHERE id=$1 AND agent_id=$2 AND revoked_at IS NULL AND visitor_version IS NULL
          AND $3::text=ANY(sites) AND cardinality(array_remove(sites,$3::text))>0`,
          [cmd.id, agent, cmd.site],
        );
        if (!result.rowCount) unavailable();
        // Replacement requests copy grants at creation time.
        const cancelled = await db.query(
          "DELETE FROM enrollment_requests WHERE agent_id=$1 AND replaces=$2 RETURNING installation_id",
          [agent, cmd.id],
        );
        for (const row of cancelled.rows)
          await audit(row.installation_id, "cancelled");
        await db.query(
          "INSERT INTO installation_events(agent_id,operator_id,installation_id,action,removed_site) VALUES ($1,$2,$3,'site_removed',$4)",
          [agent, actor.id, cmd.id, cmd.site],
        );
      } else if (cmd.action === "revoke") {
        await revoke(cmd.id);
        await db.query(
          "DELETE FROM enrollment_requests WHERE agent_id=$1 AND replaces=$2",
          [agent, cmd.id],
        );
      } else if (
        cmd.action === "add" ||
        cmd.action === "visit" ||
        cmd.action === "rotate"
      ) {
        if (!enabled)
          throw new RegistryError("Resume the agent to pair a runtime.");
        let version: string | null = null;
        let label: string,
          sites: string[],
          replaces: string | null = null;
        if (cmd.action === "rotate") {
          const old = await db.query(
            "SELECT label,sites,visitor_version FROM installations WHERE id=$1 AND agent_id=$2 AND revoked_at IS NULL FOR UPDATE",
            [cmd.id, agent],
          );
          if (!old.rowCount) unavailable();
          label = old.rows[0].label;
          version = old.rows[0].visitor_version;
          sites = version
            ? await visitorSite(db, workspace, old.rows[0].sites[0], version)
            : readSites(
                old.rows[0].sites.filter((s: string) => available.includes(s)),
                available,
              );
          replaces = cmd.id;
        } else {
          if (
            typeof cmd.label !== "string" ||
            !/^\p{L}[\p{L}\p{M}\p{N} _.-]{0,47}$/u.test(cmd.label.trim())
          )
            throw new RegistryError(
              "Start the runtime name with a letter and use up to 48 characters.",
            );
          label = cmd.label.trim();
          if (cmd.action === "visit") {
            version = cmd.version;
            sites = await visitorSite(db, workspace, cmd.id, version);
          } else sites = readSites(cmd.sites, available);
        }
        const added = await db.query(
          `INSERT INTO enrollment_requests(agent_id,owner_id,label,sites,replaces,visitor_version) VALUES ($1,$2,$3,$4,$5,$6)
 ON CONFLICT(agent_id) DO NOTHING RETURNING installation_id`,
          [agent, actor.id, label, sites, replaces, version],
        );
        if (!added.rowCount)
          throw new RegistryError(
            "Finish or cancel the current request first.",
          );
        await audit(added.rows[0].installation_id, "requested");
      } else if (cmd.action === "approve" || cmd.action === "cancel") {
        const row = await request(db, "agent_id", agent);
        if (!row || row.id !== cmd.id) unavailable();
        if (cmd.action === "approve") {
          if (
            !enabled ||
            !row.public_key ||
            fingerprint(row.public_key) !== cmd.fingerprint
          )
            unavailable();
          const pending = await db.query(
            "SELECT visitor_version FROM enrollment_requests WHERE id=$1",
            [row.id],
          );
          const version = pending.rows[0].visitor_version;
          if (version) {
            if (row.sites.length !== 1) unavailable();
            await visitorSite(db, workspace, row.sites[0], version);
          } else readSites(row.sites, available);
          if (row.replaces) await revoke(row.replaces);
          const inserted = await db.query(
            `INSERT INTO installations(id,agent_id,label,public_key,sites,visitor_version)
 SELECT installation_id,agent_id,label,public_key,sites,visitor_version FROM enrollment_requests WHERE id=$1 AND expires_at>clock_timestamp()
 ON CONFLICT(public_key) DO NOTHING RETURNING id`,
            [cmd.id],
          );
          if (!inserted.rowCount) unavailable();
          await audit(row.installation, row.replaces ? "rotated" : "approved");
        } else await audit(row.installation, "cancelled");
        await db.query("DELETE FROM enrollment_requests WHERE id=$1", [row.id]);
      } else unavailable();
      return panel(db, agent, enabled, websites);
    });
  }
}
