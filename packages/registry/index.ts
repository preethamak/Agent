import { Pool, type PoolClient } from "pg";
import { createPublicKey } from "node:crypto";

export type Agent = {
  id: string;
  name: string;
  enabled: boolean;
  version: number;
  created: string;
  installations: number;
};
export type Change =
  | { action: "create"; name: string }
  | {
      action: "rename" | "suspend" | "resume";
      id: string;
      version: number;
      name?: string;
    };
export class RegistryError extends Error {}

export function agentName(input: unknown) {
  if (typeof input !== "string") throw new RegistryError("Enter a name.");
  const name = input.normalize("NFC").trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()-]{0,63}$/u.test(name))
    throw new RegistryError(
      "Use 1–64 characters. Start with a letter or number.",
    );
  return name;
}
export class Registry {
  // The Next.js function reuses a small pool per warm instance. Pass discrete
  // fields so a connection-string option cannot override certificate checks.
  static hosted(config: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  }) {
    let pool: Pool | undefined;
    return new Registry(() => {
      if (!pool) {
        const { host, port, database, user, password } = config;
        pool = new Pool({
          host,
          port,
          database,
          user,
          password,
          ssl: { rejectUnauthorized: true },
          max: 2,
          idleTimeoutMillis: 5000,
          connectionTimeoutMillis: 5000,
          allowExitOnIdle: true,
        });
        pool.on("error", () => console.error("Registry connection closed"));
      }
      return pool;
    });
  }
  private readonly poolForRequest: () => Pool;
  private get pool() {
    return this.poolForRequest();
  }
  constructor(host: string, database: "agent_dev" | "agent_test");
  constructor(poolForRequest: () => Pool);
  constructor(
    host: string | (() => Pool),
    database?: "agent_dev" | "agent_test",
  ) {
    if (typeof host === "function") {
      this.poolForRequest = host;
      return;
    }
    if (!host.startsWith("/")) throw new Error("Local socket required");
    const pool = new Pool({
      host:
        database === "agent_test"
          ? (process.env.AGENT_TEST_SOCKET ?? host)
          : host,
      database,
      max: 5,
      connectionTimeoutMillis: 3000,
      port:
        database === "agent_test" && process.env.AGENT_TEST_SOCKET
          ? 55437
          : 5432,
    });
    this.poolForRequest = () => pool;
    pool.on("error", () => console.error("Registry connection closed"));
  }
  close() {
    return this.pool.end();
  }
  async transaction<T>(run: (db: PoolClient) => Promise<T>) {
    const db = await this.pool.connect();
    try {
      await db.query("BEGIN");
      const result = await run(db);
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK");
      if ((error as { constraint?: string }).constraint === "unique_agent_name")
        throw new RegistryError("That name is already in use.");
      throw error;
    } finally {
      db.release();
    }
  }
  async list(workspace: string): Promise<Agent[]> {
    const result = await this.pool.query(
      "SELECT id FROM workspaces WHERE browser_hash=$1",
      [workspace],
    );
    return result.rowCount ? this.listById(result.rows[0].id) : [];
  }
  async listById(
    workspace: string,
    connection: PoolClient | Pool = this.pool,
  ): Promise<Agent[]> {
    const { rows } = await connection.query<Agent>(
      `
 SELECT a.id,a.name,a.enabled,a.version,a.created_at::text AS created,
 (SELECT count(*)::int FROM installations i WHERE i.agent_id=a.id AND i.revoked_at IS NULL) AS installations
 FROM agents a WHERE a.workspace_id=$1 ORDER BY a.created_at DESC, a.id`,
      [workspace],
    );
    return rows;
  }
  async change(workspace: string, change: Change): Promise<string> {
    return this.transaction(async (db) => {
      if (change.action === "create") {
        await db.query(
          "INSERT INTO workspaces(browser_hash) VALUES ($1) ON CONFLICT DO NOTHING",
          [workspace],
        );
      }
      const match = await db.query(
        "SELECT id FROM workspaces WHERE browser_hash=$1",
        [workspace],
      );
      if (!match.rowCount)
        throw new RegistryError(
          "This agent changed or is unavailable. Refresh the list.",
        );
      return this.apply(db, match.rows[0].id, null, change);
    });
  }
  async apply(
    db: PoolClient,
    workspace: string,
    operator: string | null,
    change: Change,
  ): Promise<string> {
    let id: string;
    if (change.action === "create") {
      const name = agentName(change.name);
      const { rows } = await db.query(
        "INSERT INTO agents(workspace_id,name) VALUES($1,$2) RETURNING id",
        [workspace, name],
      );
      id = rows[0].id;
    } else {
      const rename = change.action === "rename";
      const { rowCount } = await db.query(
        `UPDATE agents a SET name=COALESCE($4,a.name), enabled=COALESCE($5,a.enabled),version=version+1
 WHERE a.workspace_id=$1 AND a.id=$2 AND a.version=$3
 AND ($5::boolean IS NULL OR a.enabled<>$5)`,
        [
          workspace,
          change.id,
          change.version,
          rename ? agentName(change.name) : null,
          rename ? null : change.action === "resume",
        ],
      );
      if (!rowCount)
        throw new RegistryError(
          "This agent changed or is unavailable. Refresh the list.",
        );
      id = change.id;
    }
    if (change.action === "suspend")
      await db.query("DELETE FROM enrollment_requests WHERE agent_id=$1", [id]);
    const event = {
      create: "created",
      rename: "renamed",
      suspend: "suspended",
      resume: "resumed",
    }[change.action];
    await db.query(
      "INSERT INTO agent_events(agent_id,action,operator_id) VALUES ($1,$2,$3)",
      [id, event, operator],
    );
    return id;
  }
  // Used by the trusted integration harness only. Operator pairing has a separate lifecycle.
  async enroll(
    workspace: string,
    id: string,
    publicKey: string,
    sites: string[],
  ) {
    const key = createPublicKey(publicKey);
    if (key.asymmetricKeyType !== "ed25519" || !sites.length)
      throw new RegistryError("Invalid installation");
    const publicPem = key.export({ type: "spki", format: "pem" });
    return this.transaction(async (db) => {
      const agent = await db.query(
        "SELECT a.id FROM agents a JOIN workspaces w ON a.workspace_id=w.id WHERE a.id=$1 AND w.browser_hash=$2 AND a.enabled FOR UPDATE OF a",
        [id, workspace],
      );
      if (!agent.rowCount) throw new RegistryError("Enrollment unavailable");
      const { rows } = await db.query(
        "INSERT INTO installations(agent_id,public_key,sites) VALUES ($1,$2,$3) RETURNING id",
        [id, publicPem, sites],
      );
      await db.query(
        "INSERT INTO agent_events(agent_id,action) VALUES ($1,'enrolled')",
        [id],
      );
      return rows[0].id as string;
    });
  }
  async revoke(workspace: string, installation: string) {
    return this.transaction(async (db) => {
      const { rows } = await db.query(
        `UPDATE installations i SET revoked_at=now() FROM agents a JOIN workspaces w ON a.workspace_id=w.id
 WHERE i.agent_id=a.id AND w.browser_hash=$1 AND i.id=$2 AND i.revoked_at IS NULL RETURNING i.agent_id`,
        [workspace, installation],
      );
      if (!rows.length) throw new RegistryError("Installation unavailable");
      await db.query(
        "INSERT INTO agent_events(agent_id,action) VALUES ($1,'revoked')",
        [rows[0].agent_id],
      );
    });
  }
  async installation(id: string, site: string) {
    const { rows } = await this.pool.query<{
      agent: string;
      publicKey: string;
    }>(
      `SELECT a.id AS agent,i.public_key AS "publicKey" FROM installations i JOIN agents a ON a.id=i.agent_id
 WHERE i.id=$1 AND a.enabled AND i.revoked_at IS NULL AND $2=ANY(i.sites)
 AND (($2 IN ('board','notes') AND i.visitor_version IS NULL) OR EXISTS (
  SELECT 1 FROM active_agent_sites d WHERE d.id::text=$2 AND (
    (d.workspace_id=a.workspace_id AND i.visitor_version IS NULL) OR
    (d.workspace_id<>a.workspace_id AND d.visitor_version=i.visitor_version
     AND starts_with(d.callback,'https://') AND cardinality(i.sites)=1)
  )))`,
      [id, site],
    );
    return rows[0] ?? null;
  }
  async subject(id: string, sector: string): Promise<string> {
    const { rows } = await this.pool.query(
      `INSERT INTO subjects(agent_id,sector)
 SELECT id,$2 FROM agents WHERE id=$1 AND enabled
 ON CONFLICT (agent_id,sector) DO UPDATE SET sector=excluded.sector RETURNING subject`,
      [id, sector],
    );
    if (!rows.length) throw new RegistryError("Identity unavailable");
    return rows[0].subject;
  }
}
