CREATE TABLE IF NOT EXISTS public.d35_admin_revoked_sessions (
  session_id uuid PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
