BEGIN;

-- Existing operators keep their original sign-in. The handle is safe to use
-- in settings without putting WebAuthn credential IDs in a page or URL.
ALTER TABLE operator_passkeys
  ADD COLUMN IF NOT EXISTS handle uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'First passkey' CHECK(length(label) BETWEEN 1 AND 48),
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS operator_key_handle ON operator_passkeys(handle);
CREATE UNIQUE INDEX IF NOT EXISTS active_operator_key_name ON operator_passkeys(operator_id,lower(label)) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS sessions_by_operator ON operator_sessions(operator_id);

-- Only one change at a time per session. Sign-out cancels it. Verification
-- and registration use different challenges, separate from normal sign-in.
CREATE TABLE IF NOT EXISTS operator_key_changes (
  session_digest text PRIMARY KEY REFERENCES operator_sessions(digest) ON DELETE CASCADE,
  challenge text UNIQUE NOT NULL,
  label text,
  remove_handle uuid,
  verified_by uuid,
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '3 minutes',
  CHECK ((label IS NULL) <> (remove_handle IS NULL)),
  CHECK (verified_by IS NULL OR remove_handle IS NULL)
);

COMMIT;
