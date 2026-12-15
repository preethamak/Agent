import { verifyBinding, websiteJwk } from "@agent/identity/site-key";
import type { PoolClient } from "pg";
import { Registry, RegistryError } from "@agent/registry";
import { lookup } from "@agent/registry/operators";
import { validId } from "@agent/registry/proof";
import {
  validateSite,
  type SiteInput,
  type SiteDetails,
} from "@agent/registry/site-details";

export type Site = SiteDetails & {
  id: string;
  disabled: boolean;
  provisioned: boolean;
};
type Row = {
  id: string;
  name: string;
  callback: string;
  sector: string;
  disabled: boolean;
  provisioned: boolean;
};
const fields =
  "id, name, callback, sector, disabled_at IS NOT NULL AS disabled,client_public_key IS NOT NULL AS provisioned";

function hydrate(row: Row): Site {
  const parsed = validateSite(row);
  if (!parsed.ok || parsed.site.sector !== row.sector)
    throw new RegistryError("Site configuration is unavailable.");
  return {
    ...parsed.site,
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

export type SiteCommand =
  | { action: "provision"; id: string; proof: string }
  | { action: "list" }
  | { action: "register"; input: SiteInput }
  | { action: "disable"; id: string };

export class SiteStore {
  private registry: Registry;
  constructor(registry: Registry) {
    this.registry = registry;
  }
  async manage(session: string, workspace: string, cmd: SiteCommand) {
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, true);
      if (!actor || actor.workspace_id !== workspace || actor.role !== "owner")
        throw new RegistryError(
          "Only the current workspace owner can manage websites.",
        );
      if (cmd?.action === "register" && cmd.input) {
        const checked = validateSite(cmd.input);
        if (!checked.ok) throw new RegistryError(checked.message);
        const { name, sector, callback } = checked.site;
        const result = await db.query(
          `INSERT INTO development_sites(workspace_id,name,sector,callback,created_by)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (sector) DO NOTHING`,
          [workspace, name, sector, callback, actor.id],
        );
        if (!result.rowCount)
          throw new RegistryError(
            "That host is reserved. Choose another loopback address, even if the port differs.",
          );
      } else if (cmd?.action === "provision" && validId(cmd.id)) {
        const {
          rows: [current],
        } = await db.query<Row>(
          `SELECT ${fields} FROM development_sites WHERE id=$1 AND workspace_id=$2 AND disabled_at IS NULL FOR UPDATE`,
          [cmd.id, workspace],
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
      } else if (cmd?.action === "disable" && validId(cmd.id)) {
        const result = await db.query(
          `UPDATE development_sites SET disabled_at=clock_timestamp(),disabled_by=$1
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
        `SELECT ${fields},client_public_key FROM development_sites WHERE disabled_at IS NULL AND client_public_key IS NOT NULL ORDER BY id`,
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
        `SELECT ${fields} FROM development_sites WHERE id=$1 AND disabled_at IS NULL`,
        [id],
      );
      return rows[0] ? hydrate(rows[0]) : null;
    });
  }
}
