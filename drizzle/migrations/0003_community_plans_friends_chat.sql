CREATE TABLE public.community_handles (
  user_id uuid PRIMARY KEY,
  handle text NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.friendships (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_a uuid NOT NULL,
  user_b uuid NOT NULL,
  requested_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (user_a < user_b),
  CHECK (requested_by IN (user_a, user_b)),
  UNIQUE (user_a, user_b)
);
CREATE INDEX friendships_user_b_idx ON public.friendships (user_b);

CREATE TABLE public.user_blocks (
  blocker uuid NOT NULL,
  blocked uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker, blocked),
  CHECK (blocker <> blocked)
);
CREATE INDEX user_blocks_blocked_idx ON public.user_blocks (blocked);

CREATE TABLE public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 600),
  city text NOT NULL CHECK (char_length(city) <= 30),
  starts_at timestamptz NOT NULL,
  listing_id text CHECK (char_length(listing_id) <= 40),
  spots integer NOT NULL CHECK (spots BETWEEN 1 AND 20),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'friends')),
  meetup text NOT NULL DEFAULT '' CHECK (char_length(meetup) <= 200),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plans_browse_idx ON public.plans (status, starts_at);
CREATE INDEX plans_host_idx ON public.plans (host_id, created_at DESC);

CREATE TABLE public.plan_members (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'accepted', 'declined', 'removed', 'left')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  PRIMARY KEY (plan_id, user_id)
);
CREATE INDEX plan_members_user_idx ON public.plan_members (user_id, status);

CREATE TABLE public.messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id uuid REFERENCES public.plans(id) ON DELETE CASCADE,
  dm_key text CHECK (char_length(dm_key) <= 80),
  sender_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((plan_id IS NULL) <> (dm_key IS NULL))
);
CREATE INDEX messages_plan_idx ON public.messages (plan_id, id DESC) WHERE plan_id IS NOT NULL;
CREATE INDEX messages_dm_idx ON public.messages (dm_key, id DESC) WHERE dm_key IS NOT NULL;
CREATE INDEX messages_sender_idx ON public.messages (sender_id, created_at DESC);

CREATE TABLE public.chat_reads (
  user_id uuid NOT NULL,
  thread text NOT NULL CHECK (char_length(thread) <= 90),
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, thread)
);

CREATE TABLE public.community_reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter uuid NOT NULL,
  target_user uuid,
  plan_id uuid,
  message_id bigint,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX community_reports_reporter_idx ON public.community_reports (reporter, created_at DESC);

-- The browser never touches these tables: only the app's server does, after checking the caller.
REVOKE ALL ON public.community_handles, public.friendships, public.user_blocks, public.plans, public.plan_members, public.messages, public.chat_reads, public.community_reports FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.community_handles, public.friendships, public.user_blocks, public.plans, public.plan_members, public.messages, public.chat_reads, public.community_reports TO service_role;

ALTER TABLE public.community_handles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;

-- Approve a join request in one locked step so parallel approvals cannot exceed the plan's spots.
CREATE OR REPLACE FUNCTION public.approve_plan_request(p_host uuid, p_plan uuid, p_user uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  v_taken integer;
  v_done integer;
BEGIN
  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan FOR UPDATE;
  IF NOT FOUND OR v_plan.host_id <> p_host THEN RETURN 'not_found'; END IF;
  IF v_plan.status <> 'open' THEN RETURN 'closed'; END IF;
  SELECT count(*) INTO v_taken FROM public.plan_members WHERE plan_id = p_plan AND status = 'accepted';
  IF v_taken >= v_plan.spots THEN RETURN 'full'; END IF;
  UPDATE public.plan_members SET status = 'accepted', decided_at = now()
    WHERE plan_id = p_plan AND user_id = p_user AND status = 'requested';
  GET DIAGNOSTICS v_done = ROW_COUNT;
  IF v_done = 0 THEN RETURN 'no_request'; END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.approve_plan_request(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_plan_request(uuid, uuid, uuid) TO service_role;