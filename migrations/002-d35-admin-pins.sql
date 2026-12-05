CREATE TABLE IF NOT EXISTS public.d35_admin_pins (
  email text PRIMARY KEY,
  pin_digest text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed boolean NOT NULL DEFAULT false
);
