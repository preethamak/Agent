import type { PoolClient } from "pg";
import { Registry, RegistryError, type Change } from "@agent/registry";

export type Member = { id: string; name: string; role: "owner" | "editor" };
export type Workspace = { id: string; owner: string };
export type ConsoleContext = {
  actor: Member;
  workspaceId: string;
  workspaces: Workspace[];
  members: Member[];
};
type Attempt = {
  challenge: string;
  new_operator: string | null;
  display_name: string | null;
  legacy_hash: string | null;
};
export type Credential = { id: string; publicKey: Uint8Array; counter: number };

function unavailable(): never {
  throw new RegistryError(
    "Workspace access changed. Refresh and sign in again.",
  );
}
async function issue(db: PoolClient, id: string, digest: string) {
  const result = await db.query(
    "INSERT INTO operator_sessions(digest,operator_id,workspace_id) SELECT $1,operator_id,workspace_id FROM workspace_members WHERE operator_id=$2 AND role='owner'",
    [digest, id],
  );
  if (!result.rowCount) unavailable();
}

// A reference identifies a Google subject for an invitation. It is never a login credential.
const googleReference =
  "left(encode(sha256(convert_to('agent-id:pilot:google:' || subject, 'UTF8')), 'hex'),32)";
// A display reference is never accepted as a credential. Do not expose the
// stored digest to the console, even to the signed-in operator.
const sessionReference =
  "encode(sha256(convert_to('console-ref:' || digest, 'UTF8')), 'hex')";

export class Operators {
  private registry: Registry;
  constructor(registry: Registry) {
    this.registry = registry;
  }
  async legacyCount(digest: string) {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query(
        "SELECT count(*)::int AS count FROM agents a JOIN workspaces w ON a.workspace_id=w.id WHERE w.browser_hash=$1",
        [digest],
      );
      return rows[0].count as number;
    });
  }
  async begin(digest: string, attempt: Attempt) {
    return this.registry.transaction(async (db) => {
      await db.query("DELETE FROM operator_challenges WHERE expires_at<=now()");
      await db.query("DELETE FROM operator_sessions WHERE expires_at<=now()");
      await db.query(
        "INSERT INTO operator_challenges(digest,challenge,new_operator,display_name,legacy_hash) VALUES ($1,$2,$3,$4,$5)",
        [
          digest,
          attempt.challenge,
          attempt.new_operator,
          attempt.display_name,
          attempt.legacy_hash,
        ],
      );
    });
  }
  async consume(digest: string) {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<Attempt>(
        "DELETE FROM operator_challenges WHERE digest=$1 AND expires_at>now() RETURNING challenge,new_operator,display_name,legacy_hash",
        [digest],
      );
      return rows[0] ?? null;
    });
  }
  async external(
    provider: string,
    subject: string,
    session: string,
    signup: string,
  ) {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<{ operator_id: string }>(
        "SELECT operator_id FROM operator_identities WHERE provider=$1 AND subject=$2",
        [provider, subject],
      );
      if (rows.length) {
        await issue(db, rows[0].operator_id, session);
        return "signed_in";
      }
      await db.query(
        "DELETE FROM operator_signup WHERE expires_at<=clock_timestamp()",
      );
      await db.query(
        "INSERT INTO operator_signup(digest,provider,subject) VALUES($1,$2,$3)",
        [signup, provider, subject],
      );
      return "enroll";
    });
  }
  async pendingProvider(signup: string) {
    const { rows } = await this.registry.transaction((db) =>
      db.query<{ provider: string }>(
        "SELECT provider FROM operator_signup WHERE digest=$1 AND expires_at>clock_timestamp()",
        [signup],
      ),
    );
    return rows[0]?.provider;
  }
  async googleInvitation(signup: string) {
    const { rows } = await this.registry.transaction((db) =>
      db.query<{ reference: string; invited: boolean }>(
        `SELECT p.reference, EXISTS(SELECT FROM operator_google_invitations i WHERE i.reference=p.reference AND i.expires_at>clock_timestamp()) AS invited
       FROM (SELECT ${googleReference} AS reference FROM operator_signup WHERE digest=$1 AND provider='google' AND expires_at>clock_timestamp()) p`,
        [signup],
      ),
    );
    return rows[0];
  }
  async register(
    id: string,
    name: string,
    legacy: string | null,
    key: Credential,
    session: string,
    signup?: string,
    redeemGoogleInvite = false,
  ) {
    return this.registry.transaction(async (db) => {
      if (redeemGoogleInvite) {
        if (!signup || legacy) unavailable();
        const redeemed = await db.query(
          `DELETE FROM operator_google_invitations WHERE expires_at>clock_timestamp()
          AND reference=(SELECT ${googleReference} FROM operator_signup WHERE digest=$1 AND provider='google' AND expires_at>clock_timestamp())`,
          [signup],
        );
        if (redeemed.rowCount !== 1) unavailable();
      }
      await db.query("INSERT INTO operators(id,display_name) VALUES($1,$2)", [
        id,
        name,
      ]);
      await db.query(
        "INSERT INTO operator_passkeys(credential_id,operator_id,public_key,sign_count) VALUES($1,$2,$3,$4)",
        [key.id, id, Buffer.from(key.publicKey), key.counter],
      );
      if (signup) {
        if (legacy) unavailable();
        const bound = await db.query(
          `WITH pending AS (
          DELETE FROM operator_signup WHERE digest=$1 AND expires_at>clock_timestamp() RETURNING provider,subject
        ) INSERT INTO operator_identities(provider,subject,operator_id) SELECT provider,subject,$2 FROM pending`,
          [signup, id],
        );
        if (!bound.rowCount) unavailable();
      }
      const ws = legacy
        ? await db.query(
            "UPDATE workspaces SET browser_hash=NULL WHERE browser_hash=$1 RETURNING id",
            [legacy],
          )
        : await db.query("INSERT INTO workspaces DEFAULT VALUES RETURNING id");
      if (!ws.rowCount) unavailable();
      const workspace = ws.rows[0].id;
      await db.query(
        "INSERT INTO workspace_members VALUES($1,$2,'owner',now())",
        [workspace, id],
      );
      await db.query(
        "INSERT INTO membership_events(workspace_id,actor_id,member_id,action) VALUES($1,$2,$2,'created')",
        [workspace, id],
      );
      await issue(db, id, session);
    });
  }
  async credential(credentialId: string) {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<{
        operator_id: string;
        public_key: Buffer;
        sign_count: string;
      }>(
        "SELECT operator_id,public_key,sign_count FROM operator_passkeys WHERE credential_id=$1 AND revoked_at IS NULL",
        [credentialId],
      );
      const key = rows[0];
      return key
        ? {
            operator: key.operator_id,
            credential: {
              id: credentialId,
              publicKey: new Uint8Array(key.public_key),
              counter: Number(key.sign_count),
            },
          }
        : null;
    });
  }
  async signedIn(
    credentialId: string,
    previous: number,
    next: number,
    session: string,
  ) {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query(
        "UPDATE operator_passkeys SET sign_count=$3 WHERE credential_id=$1 AND revoked_at IS NULL AND sign_count=$2 AND (($2::bigint=0 AND $3::bigint=0) OR $3>$2) RETURNING operator_id",
        [credentialId, previous, next],
      );
      if (!rows.length) unavailable();
      await issue(db, rows[0].operator_id, session);
    });
  }
  async signOut(session: string) {
    await this.registry.transaction((db) =>
      db.query("DELETE FROM operator_sessions WHERE digest=$1", [session]),
    );
  }

  async security(session: string) {
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, false);
      if (!actor) return null;
      const { rows } = await db.query<{
        keys: number;
        expires: Date;
      }>(
        `
        SELECT s.expires_at AS expires,
        (SELECT count(*)::int FROM operator_passkeys k WHERE k.operator_id=s.operator_id AND k.revoked_at IS NULL) AS keys
        FROM operator_sessions s WHERE s.digest=$1 AND s.operator_id=$2 AND s.expires_at>clock_timestamp()`,
        [session, actor.id],
      );
      if (!rows[0]) return null;
      const { rows: active } = await db.query<{
        reference: string;
        expires: Date;
        current: boolean;
      }>(
        `SELECT ${sessionReference} AS reference, expires_at AS expires, digest=$1 AS current
           FROM operator_sessions WHERE operator_id=$2 AND expires_at>clock_timestamp()
           ORDER BY expires_at DESC, reference`,
        [session, actor.id],
      );
      const current = active.find((row) => row.current);
      if (!current) return null;
      const sessions = active.filter((row) => !row.current);
      return {
        ...rows[0],
        name: actor.name,
        operator: actor.id,
        reference: current.reference,
        others: sessions.length,
        sessions,
      };
    });
  }
  async endSession(session: string, operator: string, reference: string) {
    if (!/^[0-9a-f]{64}$/.test(reference)) unavailable();
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, true);
      if (!actor || actor.id !== operator) unavailable();
      const result = await db.query(
        `DELETE FROM operator_sessions WHERE operator_id=$1 AND digest<>$2
         AND expires_at>clock_timestamp() AND ${sessionReference}=$3`,
        [actor.id, session, reference],
      );
      if (result.rowCount !== 1) unavailable();
    });
  }
  async endOtherSessions(session: string, operator: string) {
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, true);
      if (!actor || actor.id !== operator) unavailable();
      await db.query(
        "DELETE FROM operator_sessions WHERE operator_id=$1 AND digest<>$2 AND expires_at>clock_timestamp()",
        [actor.id, session],
      );
    });
  }

  async access(session: string) {
    return this.registry.transaction(async (db) => {
      await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const actor = await lookup(db, session, false);
      if (actor?.role !== "owner") return null;
      const { rows } = await db.query<{
        agent: string;
        name: string;
        enabled: boolean;
        id: string;
        label: string;
        pending: boolean;
        proof: boolean;
        expires: Date | null;
        host: string;
        site: string;
        removable: boolean;
        available: boolean;
      }>(
        `
      WITH mine AS (SELECT id,name,enabled,workspace_id FROM agents WHERE workspace_id=$1),
      grants AS (
        SELECT i.agent_id,i.id,i.label,i.sites,i.visitor_version,false AS pending,false AS proof,NULL::timestamptz AS expires
        FROM installations i JOIN mine m ON i.agent_id=m.id WHERE i.revoked_at IS NULL
        UNION ALL
        SELECT r.agent_id,r.id,r.label,r.sites,r.visitor_version,true,r.public_key IS NOT NULL,r.expires_at
        FROM enrollment_requests r JOIN mine m ON r.agent_id=m.id
        WHERE r.owner_id=$2 AND r.expires_at>clock_timestamp() AND m.enabled
      )
      SELECT m.id AS agent,m.name,m.enabled,g.id,g.label,g.pending,g.proof,g.expires,x.site,
        (NOT g.pending AND g.visitor_version IS NULL AND cardinality(g.sites)>1
         AND EXISTS(SELECT FROM pg_attribute WHERE attrelid='installation_events'::regclass
           AND attname='removed_site' AND NOT attisdropped)
         AND has_column_privilege('installations','sites','UPDATE')) AS removable,
        CASE WHEN x.site IN ('board','notes') THEN initcap(x.site)
             ELSE coalesce(d.sector,'Unavailable website') END AS host,
        coalesce(m.enabled AND NOT g.pending AND (
          (x.site IN ('board','notes') AND g.visitor_version IS NULL) OR
          (v.id IS NOT NULL AND ((v.workspace_id=m.workspace_id AND g.visitor_version IS NULL)
          OR (v.workspace_id<>m.workspace_id AND v.visitor_version=g.visitor_version
          AND starts_with(v.callback,'https://') AND cardinality(g.sites)=1)))),false) AS available
      FROM grants g JOIN mine m ON m.id=g.agent_id
      CROSS JOIN LATERAL unnest(g.sites) x(site)
      LEFT JOIN development_sites d ON d.id::text=x.site AND (d.workspace_id=m.workspace_id OR g.visitor_version IS NOT NULL)
      LEFT JOIN active_agent_sites v ON v.id=d.id
      ORDER BY g.pending DESC,m.name,g.label,g.id,host`,
        [actor.workspace_id, actor.id],
      );
      return { workspace: actor.workspace_id, owner: actor.name, rows };
    });
  }
  async ownerActivity(session: string) {
    return this.registry.transaction(async (db) => {
      await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const actor = await lookup(db, session, false);
      if (actor?.role !== "owner") return null;
      const agents = await this.registry.listById(actor.workspace_id, db);
      const { rows } = await db.query<{
        name: string;
        action: string;
        at: Date;
      }>(
        `SELECT a.name,e.action,e.created_at AS at FROM agents a
         CROSS JOIN LATERAL (
           (SELECT id,action,created_at,1 AS source FROM agent_events
            WHERE agent_id=a.id ORDER BY id DESC LIMIT 25)
           UNION ALL
           (SELECT id,action,created_at,2 AS source FROM installation_events
            WHERE agent_id=a.id ORDER BY id DESC LIMIT 25)
         ) e
         WHERE a.workspace_id=$1
         ORDER BY e.created_at DESC,e.source DESC,e.id DESC LIMIT 25`,
        [actor.workspace_id],
      );
      return {
        enabled: agents.filter((a) => a.enabled).length,
        suspended: agents.filter((a) => !a.enabled).length,
        installations: agents.reduce((count, a) => count + a.installations, 0),
        events: rows.map(({ name, action, at }) => ({
          name,
          action,
          at: at.toISOString(),
        })),
      };
    });
  }
  async dashboard(session: string) {
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, false);
      if (!actor) return null;
      const workspaceId = actor.workspace_id;
      const { rows: workspaces } = await db.query<Workspace>(
        `SELECT m.workspace_id AS id,o.display_name AS owner FROM workspace_members m
 JOIN workspace_members own ON m.workspace_id=own.workspace_id AND own.role='owner'
 JOIN operators o ON own.operator_id=o.id WHERE m.operator_id=$1 ORDER BY m.created_at,m.workspace_id`,
        [actor.id],
      );
      const { rows: members } = await db.query<Member>(
        `SELECT m.operator_id AS id,o.display_name AS name,m.role FROM workspace_members m
 JOIN operators o ON m.operator_id=o.id WHERE m.workspace_id=$1 ORDER BY m.role DESC,m.created_at`,
        [workspaceId],
      );
      const context: ConsoleContext = {
        actor: { id: actor.id, name: actor.name, role: actor.role },
        workspaceId,
        workspaces,
        members,
      };
      return { context, agents: await this.registry.listById(workspaceId, db) };
    });
  }
  async change(session: string, workspaceId: string, change: Change) {
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, true);
      if (!actor || actor.workspace_id !== workspaceId) unavailable();
      return this.registry.apply(db, workspaceId, actor.id, change);
    });
  }
  async manage(
    session: string,
    current: string,
    action: "switch" | "add" | "remove",
    target: string,
  ) {
    return this.registry.transaction(async (db) => {
      const actor = await lookup(db, session, true);
      if (!actor || actor.workspace_id !== current) unavailable();
      if (action === "switch") {
        const { rowCount } = await db.query(
          "UPDATE operator_sessions s SET workspace_id=$2 WHERE digest=$1 AND EXISTS(SELECT 1 FROM workspace_members m WHERE m.operator_id=s.operator_id AND m.workspace_id=$2)",
          [session, target],
        );
        if (!rowCount) unavailable();
        return;
      }
      if (actor.role !== "owner" || actor.id === target) unavailable();
      if (action === "add") {
        const { rowCount } = await db.query(
          "INSERT INTO workspace_members(workspace_id,operator_id,role) SELECT $1,id,'editor' FROM operators WHERE id=$2 ON CONFLICT DO NOTHING",
          [current, target],
        );
        if (!rowCount)
          throw new RegistryError(
            "Check the operator ID. This person may already be a member.",
          );
      } else if (action === "remove") {
        const { rowCount } = await db.query(
          "DELETE FROM workspace_members WHERE workspace_id=$1 AND operator_id=$2 AND role='editor'",
          [current, target],
        );
        if (!rowCount) unavailable();
      } else unavailable();
      if (action === "remove")
        await db.query(
          "DELETE FROM enrollment_requests r USING agents a WHERE a.id=r.agent_id AND a.workspace_id=$1",
          [current],
        );
      await db.query(
        "INSERT INTO membership_events(workspace_id,actor_id,member_id,action) VALUES ($1,$2,$3,$4)",
        [current, actor.id, target, action === "add" ? "added" : "removed"],
      );
    });
  }
}

export async function lookup(db: PoolClient, digest: string, write: boolean) {
  const { rows } = await db.query<Member & { workspace_id: string }>(
    `SELECT o.id,o.display_name AS name,m.workspace_id,m.role FROM operator_sessions s
 JOIN workspace_members m USING(workspace_id,operator_id) JOIN operators o ON m.operator_id=o.id
 WHERE s.digest=$1 AND s.expires_at>now() FOR SHARE OF m ` +
      (write ? "FOR UPDATE OF s" : "FOR SHARE OF s"),
    [digest],
  );
  return rows[0] ?? null;
}
