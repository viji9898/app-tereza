CREATE TABLE IF NOT EXISTS public.d35_submissions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
  email_status text NOT NULL DEFAULT 'pending'
    CHECK (email_status IN ('pending', 'accepted', 'failed'))
);
