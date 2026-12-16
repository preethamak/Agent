import type { PoolClient } from "pg";
import { Registry, RegistryError } from "@agent/registry";
import type { Credential } from "@agent/registry/operators";

export type PasskeySummary = { handle: string; label: string; created: string };
export type KeyChange =
  { action: "add"; label: string } | { action: "remove"; handle: string };
type Attempt = {
  operator: string;
  challenge: string;
  label: string | null;
  remove_handle: string | null;
  verified_by: string | null;
};

function unavailable(): never {
  throw new RegistryError("This request expired or changed. Start again.");
}

// Serialize changes for one account, including attempts in other workspaces.
// Lock the operator before individual sessions so two removals cannot each
// rely on the other key as the last remaining credential.
async function lockAccount(db: PoolClient, session: string, operator: string) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM operators WHERE id=$1 FOR NO KEY UPDATE",
    [operator],
  );
  if (!rowCount) unavailable();
  const result = await db.query(
    "SELECT 1 FROM operator_sessions WHERE digest=$1 AND operator_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
    [session, operator],
  );
  if (!result.rowCount) unavailable();
}

async function checkLabel(db: PoolClient, operator: string, label: string) {
  const { rows } = await db.query<{ used: boolean }>(
    "SELECT lower(label)=lower($2) AS used FROM operator_passkeys WHERE operator_id=$1 AND revoked_at IS NULL",
    [operator, label],
  );
  if (rows.some((row) => row.used))
    throw new RegistryError("You already have a passkey with that name.");
  if (rows.length >= 8)
    throw new RegistryError(
      "Remove a passkey before adding another. You can keep up to eight.",
    );
}

export class Passkeys {
  private registry: Registry;
  constructor(registry: Registry) {
    this.registry = registry;
  }

  async list(session: string) {
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<
        PasskeySummary & { operator: string; name: string }
      >(
        `SELECT o.id AS operator, o.display_name AS name,k.handle,k.label,
          to_char(k.created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS created
         FROM operator_sessions s JOIN operators o ON s.operator_id=o.id
         JOIN operator_passkeys k ON k.operator_id=o.id AND k.revoked_at IS NULL
         WHERE s.digest=$1 AND s.expires_at>clock_timestamp()
         ORDER BY k.created_at,k.handle`,
        [session],
      );
      if (!rows.length) return null;
      return {
        operator: rows[0].operator,
        name: rows[0].name,
        keys: rows.map(({ handle, label, created }) => ({
          handle,
          label,
          created,
        })),
      };
    });
  }

  async begin(
    session: string,
    operator: string,
    change: KeyChange,
    challenge: string,
  ) {
    return this.registry.transaction(async (db) => {
      await lockAccount(db, session, operator);
      let label: string | null = null;
      let remove: string | null = null;
      if (change?.action === "add" && typeof change.label === "string") {
        label = change.label.normalize("NFC").trim();
        if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()'-]{0,47}$/u.test(label))
          throw new RegistryError(
            "Use 1–48 characters, starting with a letter or number.",
          );
        await checkLabel(db, operator, label);
      } else if (
        change?.action === "remove" &&
        typeof change.handle === "string"
      ) {
        remove = change.handle;
      } else unavailable();
      const { rows } = await db.query<{
        handle: string;
        credential_id: string;
      }>(
        "SELECT handle,credential_id FROM operator_passkeys WHERE operator_id=$1 AND revoked_at IS NULL",
        [operator],
      );
      if (remove !== null && !rows.some((k) => k.handle === remove))
        unavailable();
      const allowed = rows
        .filter((k) => k.handle !== remove)
        .map((k) => ({ id: k.credential_id, type: "public-key" as const }));
      if (!allowed.length)
        throw new RegistryError(
          "Add another passkey before removing this one.",
        );
      await db.query(
        `INSERT INTO operator_key_changes (session_digest, challenge, label, remove_handle)
          VALUES ($1,$2,$3,$4) ON CONFLICT (session_digest) DO UPDATE SET
          challenge=EXCLUDED.challenge, label=EXCLUDED.label, remove_handle=EXCLUDED.remove_handle,
          verified_by=NULL,expires_at=EXCLUDED.expires_at`,
        [session, challenge, label, remove],
      );
      return allowed;
    });
  }

  // Consume before cryptographic verification, including on an invalid response.
  async take(session: string, challenge: string, stage: "verify" | "register") {
    if (typeof challenge !== "string" || challenge.length > 256) unavailable();
    return this.registry.transaction(async (db) => {
      const { rows } = await db.query<Attempt>(
        `DELETE FROM operator_key_changes c USING operator_sessions s
          WHERE s.digest=c.session_digest AND s.digest=$1 AND c.challenge=$2
          AND (c.verified_by IS NOT NULL)=$3 AND s.expires_at>clock_timestamp() AND c.expires_at>clock_timestamp()
          RETURNING s.operator_id AS operator,c.challenge,c.label,c.remove_handle,c.verified_by`,
        [session, challenge, stage === "register"],
      );
      if (!rows.length) unavailable();
      return rows[0];
    });
  }

  async confirm(
    session: string,
    attempt: Attempt,
    proof: { id: string; previous: number; next: number },
    registration: string | null,
  ) {
    return this.registry.transaction(async (db) => {
      const operator = attempt.operator;
      await lockAccount(db, session, operator);
      if (attempt.verified_by) unavailable();
      const { rows } = await db.query<{ handle: string }>(
        `UPDATE operator_passkeys SET sign_count=$4
          WHERE operator_id=$1 AND credential_id=$2 AND sign_count=$3 AND revoked_at IS NULL
          AND (($3::bigint=0 AND $4::bigint=0) OR $4>$3) RETURNING handle`,
        [operator, proof.id, proof.previous, proof.next],
      );
      const verified = rows[0]?.handle;
      if (!verified || verified === attempt.remove_handle) unavailable();
      if (attempt.remove_handle) {
        const result = await db.query(
          "UPDATE operator_passkeys SET revoked_at=clock_timestamp() WHERE handle=$1 AND operator_id=$2 AND revoked_at IS NULL",
          [attempt.remove_handle, operator],
        );
        if (!result.rowCount) unavailable();
        await db.query(
          "DELETE FROM operator_sessions WHERE operator_id=$1 AND digest<>$2",
          [operator, session],
        );
        return;
      }
      if (!attempt.label || !registration) unavailable();
      const result = await db.query(
        `INSERT INTO operator_key_changes(session_digest,challenge,label,verified_by)
         VALUES($1,$2,$3,$4) ON CONFLICT(session_digest) DO NOTHING`,
        [session, registration, attempt.label, verified],
      );
      if (!result.rowCount) unavailable();
      const active = await db.query<{ credential_id: string }>(
        "SELECT credential_id FROM operator_passkeys WHERE operator_id=$1 AND revoked_at IS NULL",
        [operator],
      );
      return active.rows.map((row) => ({
        type: "public-key" as const,
        id: row.credential_id,
      }));
    });
  }

  async add(session: string, attempt: Attempt, key: Credential) {
    return this.registry.transaction(async (db) => {
      if (!attempt.verified_by || !attempt.label) unavailable();
      await lockAccount(db, session, attempt.operator);
      await checkLabel(db, attempt.operator, attempt.label);
      const result = await db.query(
        `INSERT INTO operator_passkeys(operator_id,credential_id,public_key,sign_count,label)
         SELECT operator_id,$3,$4,$5,$6 FROM operator_passkeys
         WHERE operator_id=$1 AND handle=$2 AND revoked_at IS NULL
         ON CONFLICT DO NOTHING`,
        [
          attempt.operator,
          attempt.verified_by,
          key.id,
          Buffer.from(key.publicKey),
          key.counter,
          attempt.label,
        ],
      );
      if (!result.rowCount) unavailable();
    });
  }
}
