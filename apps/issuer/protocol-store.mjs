import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { errors } from "oidc-provider";

const children = new Set([
  "AccessToken",
  "AuthorizationCode",
  "RefreshToken",
  "DeviceCode",
  "BackchannelAuthenticationRequest",
  "PreAuthorizedCode",
  "AgentBinding",
]);
const mutable = new Set(["Interaction", "Session", "Grant", "AgentChallenge"]);

export function protocolStore(registry, secret) {
  if (!Buffer.isBuffer(secret) || secret.length !== 32)
    throw new Error("Missing issuer storage key");
  const derive = (purpose) =>
    Buffer.from(hkdfSync("sha256", secret, "agent-issuer-v1", purpose, 32));
  const encryptionKey = derive("payload"),
    indexKey = derive("index");
  function digest(kind, value) {
    if (typeof value !== "string" || !value)
      throw new TypeError("Missing protocol identifier");
    return createHmac("sha256", indexKey)
      .update(JSON.stringify([kind, value]))
      .digest();
  }
  function seal(id, payload) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
    cipher.setAAD(id);
    const data = Buffer.concat([
      cipher.update(JSON.stringify(payload), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]);
  }
  function unpack(row) {
    if (!row) return undefined;
    const { record_id, sealed, consumed_at } = row;
    const cipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey,
      sealed.subarray(0, 12),
    );
    cipher.setAAD(record_id);
    cipher.setAuthTag(sealed.subarray(12, 28));
    const payload = JSON.parse(
      Buffer.concat([
        cipher.update(sealed.subarray(28)),
        cipher.final(),
      ]).toString("utf8"),
    );
    if (consumed_at)
      payload.consumed = Math.floor(consumed_at.getTime() / 1000);
    return payload;
  }
  const query = (sql, values) =>
    registry.transaction((db) => db.query(sql, values));

  // Only fixed, application-owned column names are interpolated.
  function adapter(model) {
    const key = (id) => digest(model, id);
    async function find(column, value) {
      if (!value) return undefined;
      const { rows } = await query(
        `SELECT record_id,sealed,consumed_at FROM issuer_records
      WHERE model=$1 AND ${column}=$2 AND expires_at>clock_timestamp()`,
        [model, value],
      );
      return unpack(rows[0]);
    }
    return {
      find: (id) => find("record_id", id && key(id)),
      findByUid: (uid) => find("session_uid", uid && digest("uid", uid)),
      findByUserCode: (code) => find("user_code", code && digest("user", code)),
      async upsert(id, payload, seconds) {
        if (!Number.isFinite(seconds))
          throw new Error("Protocol records require an expiry");
        const record = key(id);
        const parent =
          children.has(model) && payload.grantId
            ? digest("Grant", payload.grantId)
            : null;
        const uid =
          model === "Session" && payload.uid
            ? digest("uid", payload.uid)
            : null;
        const user = payload.userCode ? digest("user", payload.userCode) : null;
        await registry.transaction(async (db) => {
          if (parent) {
            // Serialize issuance against a concurrent grant deletion. The FK also
            // removes existing children when the grant is revoked or pruned.
            const grant = await db.query(
              "SELECT 1 FROM issuer_records WHERE model='Grant' AND record_id=$1 AND expires_at>clock_timestamp() FOR KEY SHARE",
              [parent],
            );
            if (!grant.rowCount) throw new errors.InvalidGrant();
          }
          const result = await db.query(
            `INSERT INTO issuer_records AS old
      (record_id,model,sealed,expires_at,session_uid,user_code,grant_ref)
      VALUES ($1,$2,$3,clock_timestamp()+$4::double precision*interval '1 second',$5,$6,$7)
      ON CONFLICT(record_id) DO UPDATE SET sealed=excluded.sealed,
       expires_at=excluded.expires_at,session_uid=excluded.session_uid,user_code=excluded.user_code
      WHERE old.consumed_at IS NULL AND ($8 OR
        (old.model='ReplayDetection' AND old.expires_at<=clock_timestamp()))`,
            [
              record,
              model,
              seal(record, payload),
              seconds,
              uid,
              user,
              parent,
              mutable.has(model),
            ],
          );
          if (!result.rowCount) throw new errors.InvalidGrant();
        });
      },
      async consume(id) {
        // oidc-provider calls find and consume separately. Only one concurrent
        // caller may move this live record into the consumed state.
        const result = await query(
          `UPDATE issuer_records SET consumed_at=clock_timestamp()
      WHERE record_id=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp()`,
          [key(id)],
        );
        if (!result.rowCount) throw new errors.InvalidGrant();
      },
      async destroy(id) {
        await query("DELETE FROM issuer_records WHERE record_id=$1", [key(id)]);
      },
      async revokeByGrantId(id) {
        await query(
          "DELETE FROM issuer_records WHERE model='Grant' AND record_id=$1",
          [digest("Grant", id)],
        );
      },
    };
  }
  const challenges = adapter("AgentChallenge");
  const bindings = adapter("AgentBinding");
  return {
    adapter,
    cookieKey: derive("cookie").toString("base64url"),
    async remember(uid, entry) {
      await challenges.upsert(uid, entry, 60);
    },
    async take(uid) {
      const { rows } = await query(
        `UPDATE issuer_records SET consumed_at=clock_timestamp()
     WHERE record_id=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp()
     RETURNING record_id,sealed`,
        [digest("AgentChallenge", uid)],
      );
      return unpack(rows[0]);
    },
    async bind(grantId, installation) {
      await bindings.upsert(grantId, { grantId, installation }, 300);
    },
    async installation(grantId) {
      return (await bindings.find(grantId))?.installation;
    },
    async prune() {
      const result =
        await query(`DELETE FROM issuer_records WHERE record_id IN (
      SELECT record_id FROM issuer_records WHERE expires_at<=clock_timestamp()
      ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED)`);
      return result.rowCount;
    },
  };
}
