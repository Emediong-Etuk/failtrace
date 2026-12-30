CREATE TABLE IF NOT EXISTS users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), github_id bigint UNIQUE NOT NULL, login text NOT NULL, avatar_url text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions (id_hash text PRIMARY KEY, public_id uuid NOT NULL DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, user_agent text, created_at timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS available_repos (user_id uuid REFERENCES users ON DELETE CASCADE, github_id bigint, full_name text NOT NULL, private boolean NOT NULL, can_push boolean NOT NULL, default_branch text NOT NULL, installation_id bigint NOT NULL, PRIMARY KEY (user_id, github_id));
CREATE TABLE IF NOT EXISTS repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, github_id bigint NOT NULL, full_name text NOT NULL, private boolean NOT NULL,
  default_branch text NOT NULL, installation_id bigint, access text NOT NULL CHECK (access IN ('connector','installation')), auto_investigate boolean NOT NULL DEFAULT true,
  index_job uuid, index_status text NOT NULL DEFAULT 'pending', index_progress int NOT NULL DEFAULT 0, profile jsonb, created_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz, UNIQUE (user_id, github_id));
CREATE TABLE IF NOT EXISTS investigations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, repository_id uuid NOT NULL REFERENCES repositories ON DELETE CASCADE, run_id bigint NOT NULL,
  trigger text NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed')), stage text NOT NULL DEFAULT 'queued', error text, report jsonb,
  fix_status text NOT NULL DEFAULT 'none' CHECK (fix_status IN ('none','proposed','creating','approved','rejected','verified')), pr_url text, pr_number int, pr_branch text,
  created_at timestamptz NOT NULL DEFAULT now(), dispatched_at timestamptz, started_at timestamptz, completed_at timestamptz, last_event_at timestamptz, UNIQUE (repository_id, run_id));
CREATE INDEX IF NOT EXISTS investigations_user ON investigations (user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS events (job_id uuid NOT NULL, seq int NOT NULL, at timestamptz NOT NULL, stage text NOT NULL, level text NOT NULL, action text NOT NULL, message text NOT NULL, detail jsonb, PRIMARY KEY (job_id, seq));
CREATE TABLE IF NOT EXISTS approvals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), investigation_id uuid UNIQUE NOT NULL REFERENCES investigations ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, decision text NOT NULL CHECK (decision IN ('approved','rejected')), at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS audit (event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), at timestamptz NOT NULL DEFAULT now(), user_id uuid, repository_id uuid, run_id bigint, investigation_id uuid, action text NOT NULL, result text NOT NULL, provider_ref text, evidence_ref text);
CREATE INDEX IF NOT EXISTS audit_user ON audit (user_id, at DESC);
CREATE TABLE IF NOT EXISTS webhook_deliveries (id text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS rate_limits (key text NOT NULL, bucket bigint NOT NULL, n int NOT NULL, PRIMARY KEY (key, bucket));
CREATE TABLE IF NOT EXISTS config (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION audit_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit records cannot be changed'; END $$;
DROP TRIGGER IF EXISTS audit_guard ON audit;
CREATE TRIGGER audit_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON audit FOR EACH STATEMENT EXECUTE FUNCTION audit_is_append_only();
