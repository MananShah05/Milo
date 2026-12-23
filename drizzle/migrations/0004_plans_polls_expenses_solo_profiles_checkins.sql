CREATE TABLE public.community_profiles (
  user_id uuid PRIMARY KEY,
  interests text[] NOT NULL DEFAULT '{}' CHECK (cardinality(interests) <= 8),
  languages text[] NOT NULL DEFAULT '{}' CHECK (cardinality(languages) <= 6),
  budget text CHECK (budget IN ('low', 'mid', 'high')),
  share boolean NOT NULL DEFAULT false,
  upi_id text CHECK (char_length(upi_id) <= 80),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.plan_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('datetime', 'film', 'dining', 'custom')),
  question text NOT NULL CHECK (char_length(question) BETWEEN 3 AND 120),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  winner_option bigint,
  applied_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plan_polls_plan_idx ON public.plan_polls (plan_id, created_at DESC);

CREATE TABLE public.plan_poll_options (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  poll_id uuid NOT NULL REFERENCES public.plan_polls(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  starts_at timestamptz,
  listing_id text CHECK (char_length(listing_id) <= 40)
);
CREATE INDEX plan_poll_options_poll_idx ON public.plan_poll_options (poll_id, position);

CREATE TABLE public.plan_poll_votes (
  poll_id uuid NOT NULL REFERENCES public.plan_polls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  option_id bigint NOT NULL REFERENCES public.plan_poll_options(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);
CREATE INDEX plan_poll_votes_option_idx ON public.plan_poll_votes (option_id);

CREATE TABLE public.plan_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  payer uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('ticket', 'food', 'travel', 'custom')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 1 AND 100000000),
  participants uuid[] NOT NULL,
  shares integer[] NOT NULL,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(participants) BETWEEN 1 AND 21 AND cardinality(participants) = cardinality(shares))
);
CREATE INDEX plan_expenses_plan_idx ON public.plan_expenses (plan_id, created_at DESC);

CREATE TABLE public.plan_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  from_user uuid NOT NULL,
  to_user uuid NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 1 AND 100000000),
  status text NOT NULL DEFAULT 'reported' CHECK (status IN ('reported', 'confirmed', 'rejected', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CHECK (from_user <> to_user)
);
CREATE INDEX plan_settlements_plan_idx ON public.plan_settlements (plan_id, created_at DESC);
CREATE INDEX plan_settlements_to_idx ON public.plan_settlements (to_user, status);
CREATE UNIQUE INDEX plan_settlements_one_waiting_idx ON public.plan_settlements (plan_id, from_user, to_user) WHERE status = 'reported';

CREATE TABLE public.solo_optins (
  user_id uuid NOT NULL,
  listing_id text NOT NULL CHECK (char_length(listing_id) <= 40),
  occurrence text NOT NULL CHECK (occurrence ~ '^\d{4}-\d{2}-\d{2}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id, occurrence)
);
CREATE INDEX solo_optins_listing_idx ON public.solo_optins (listing_id, occurrence);

CREATE TABLE public.home_checkins (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  from_user uuid NOT NULL,
  to_user uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK (from_user <> to_user)
);
CREATE INDEX home_checkins_to_idx ON public.home_checkins (to_user, created_at DESC);
CREATE INDEX home_checkins_from_idx ON public.home_checkins (from_user, created_at DESC);
CREATE INDEX home_checkins_plan_idx ON public.home_checkins (plan_id);

REVOKE ALL ON public.community_profiles, public.plan_polls, public.plan_poll_options, public.plan_poll_votes, public.plan_expenses, public.plan_settlements, public.solo_optins, public.home_checkins FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.community_profiles, public.plan_polls, public.plan_poll_options, public.plan_poll_votes, public.plan_expenses, public.plan_settlements, public.solo_optins, public.home_checkins TO service_role;

ALTER TABLE public.community_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.solo_optins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_checkins ENABLE ROW LEVEL SECURITY;

-- Host or accepted member of a plan.
CREATE OR REPLACE FUNCTION public.plan_insider(p_plan uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.plans WHERE id = p_plan AND host_id = p_user)
      OR EXISTS (SELECT 1 FROM public.plan_members WHERE plan_id = p_plan AND user_id = p_user AND status = 'accepted');
$$;

-- A poll and its choices are created together, by an insider, with at most 5 open polls per plan.
CREATE OR REPLACE FUNCTION public.create_plan_poll(p_user uuid, p_plan uuid, p_kind text, p_question text, p_options jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status text;
  v_open integer;
  v_poll uuid;
  v_n integer;
BEGIN
  SELECT status INTO v_status FROM public.plans WHERE id = p_plan FOR UPDATE;
  IF NOT FOUND OR NOT public.plan_insider(p_plan, p_user) THEN RETURN 'not_member'; END IF;
  IF v_status <> 'open' THEN RETURN 'closed'; END IF;
  SELECT count(*) INTO v_open FROM public.plan_polls WHERE plan_id = p_plan AND status = 'open';
  IF v_open >= 5 THEN RETURN 'too_many'; END IF;
  v_n := jsonb_array_length(p_options);
  IF v_n < 2 OR v_n > 6 THEN RETURN 'bad_options'; END IF;
  INSERT INTO public.plan_polls (plan_id, created_by, kind, question) VALUES (p_plan, p_user, p_kind, p_question) RETURNING id INTO v_poll;
  INSERT INTO public.plan_poll_options (poll_id, position, label, starts_at, listing_id)
    SELECT v_poll, (o.ord)::integer, o.val->>'label', (o.val->>'startsAt')::timestamptz, o.val->>'listingId'
    FROM jsonb_array_elements(p_options) WITH ORDINALITY AS o(val, ord);
  RETURN v_poll::text;
END;
$$;

-- One vote per member; voting again moves the vote. Refused once the poll is closed.
CREATE OR REPLACE FUNCTION public.cast_poll_vote(p_user uuid, p_poll uuid, p_option bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_poll public.plan_polls%ROWTYPE;
BEGIN
  SELECT * INTO v_poll FROM public.plan_polls WHERE id = p_poll FOR UPDATE;
  IF NOT FOUND OR NOT public.plan_insider(v_poll.plan_id, p_user) THEN RETURN 'not_member'; END IF;
  IF v_poll.status <> 'open' THEN RETURN 'closed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plan_poll_options WHERE id = p_option AND poll_id = p_poll) THEN RETURN 'bad_option'; END IF;
  INSERT INTO public.plan_poll_votes (poll_id, user_id, option_id) VALUES (p_poll, p_user, p_option)
    ON CONFLICT (poll_id, user_id) DO UPDATE SET option_id = EXCLUDED.option_id, updated_at = now();
  RETURN 'ok';
END;
$$;

-- Only the host closes a poll, choosing the winner.
CREATE OR REPLACE FUNCTION public.close_plan_poll(p_host uuid, p_poll uuid, p_option bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_poll public.plan_polls%ROWTYPE;
BEGIN
  SELECT * INTO v_poll FROM public.plan_polls WHERE id = p_poll FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.plans WHERE id = v_poll.plan_id AND host_id = p_host) THEN RETURN 'not_host'; END IF;
  IF v_poll.status <> 'open' THEN RETURN 'closed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plan_poll_options WHERE id = p_option AND poll_id = p_poll) THEN RETURN 'bad_option'; END IF;
  UPDATE public.plan_polls SET status = 'closed', winner_option = p_option, closed_at = now() WHERE id = p_poll;
  RETURN 'ok';
END;
$$;

-- The host applies a winning date and time to the plan, once.
CREATE OR REPLACE FUNCTION public.apply_poll_time(p_host uuid, p_poll uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_poll public.plan_polls%ROWTYPE;
  v_when timestamptz;
BEGIN
  SELECT * INTO v_poll FROM public.plan_polls WHERE id = p_poll FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.plans WHERE id = v_poll.plan_id AND host_id = p_host) THEN RETURN 'not_host'; END IF;
  IF v_poll.status <> 'closed' OR v_poll.kind <> 'datetime' OR v_poll.winner_option IS NULL THEN RETURN 'not_ready'; END IF;
  IF v_poll.applied_at IS NOT NULL THEN RETURN 'already'; END IF;
  SELECT starts_at INTO v_when FROM public.plan_poll_options WHERE id = v_poll.winner_option;
  IF v_when IS NULL OR v_when <= now() THEN RETURN 'past'; END IF;
  UPDATE public.plans SET starts_at = v_when WHERE id = v_poll.plan_id AND status = 'open';
  IF NOT FOUND THEN RETURN 'plan_closed'; END IF;
  UPDATE public.plan_polls SET applied_at = now() WHERE id = p_poll;
  RETURN 'ok';
END;
$$;

-- An expense is saved only if the payer and everyone sharing it are in the plan and the shares add up exactly.
CREATE OR REPLACE FUNCTION public.add_plan_expense(p_user uuid, p_plan uuid, p_payer uuid, p_category text, p_label text, p_amount integer, p_participants uuid[], p_shares integer[])
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_total bigint;
  v_id uuid;
  v_u uuid;
BEGIN
  PERFORM 1 FROM public.plans WHERE id = p_plan FOR UPDATE;
  IF NOT FOUND OR NOT public.plan_insider(p_plan, p_user) THEN RETURN 'not_member'; END IF;
  IF NOT public.plan_insider(p_plan, p_payer) THEN RETURN 'bad_people'; END IF;
  IF cardinality(p_participants) < 1 OR cardinality(p_participants) <> cardinality(p_shares) THEN RETURN 'bad_split'; END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_participants) AS x) <> cardinality(p_participants) THEN RETURN 'bad_people'; END IF;
  FOREACH v_u IN ARRAY p_participants LOOP
    IF NOT public.plan_insider(p_plan, v_u) THEN RETURN 'bad_people'; END IF;
  END LOOP;
  SELECT sum(s) INTO v_total FROM unnest(p_shares) AS s;
  IF v_total <> p_amount OR EXISTS (SELECT 1 FROM unnest(p_shares) AS s WHERE s < 0) THEN RETURN 'bad_split'; END IF;
  IF (SELECT count(*) FROM public.plan_expenses WHERE plan_id = p_plan AND removed_at IS NULL) >= 100 THEN RETURN 'too_many'; END IF;
  INSERT INTO public.plan_expenses (plan_id, created_by, payer, category, label, amount_paise, participants, shares)
    VALUES (p_plan, p_user, p_payer, p_category, p_label, p_amount, p_participants, p_shares) RETURNING id INTO v_id;
  RETURN v_id::text;
END;
$$;

-- Which of these accounts have confirmed their email, read from the sign-in system only.
CREATE OR REPLACE FUNCTION public.community_confirmed(p_ids uuid[])
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id FROM auth.users u WHERE u.id = ANY (p_ids) AND u.email_confirmed_at IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.plan_insider(uuid, uuid), public.create_plan_poll(uuid, uuid, text, text, jsonb), public.cast_poll_vote(uuid, uuid, bigint), public.close_plan_poll(uuid, uuid, bigint), public.apply_poll_time(uuid, uuid), public.add_plan_expense(uuid, uuid, uuid, text, text, integer, uuid[], integer[]), public.community_confirmed(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_insider(uuid, uuid), public.create_plan_poll(uuid, uuid, text, text, jsonb), public.cast_poll_vote(uuid, uuid, bigint), public.close_plan_poll(uuid, uuid, bigint), public.apply_poll_time(uuid, uuid), public.add_plan_expense(uuid, uuid, uuid, text, text, integer, uuid[], integer[]), public.community_confirmed(uuid[]) TO service_role;