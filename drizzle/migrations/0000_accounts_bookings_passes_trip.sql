-- Profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT TO authenticated
  USING (id = (select auth.uid()));
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

CREATE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(btrim(left(NEW.raw_user_meta_data->>'display_name', 60)), ''),
      NULLIF(btrim(left(split_part(COALESCE(NEW.email, ''), '@', 1), 60)), ''),
      'Fan'
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Bookings
CREATE TABLE public.bookings (
  id text PRIMARY KEY,
  user_id uuid NOT NULL,
  event_id text NOT NULL,
  section_id text NOT NULL,
  qty integer NOT NULL CHECK (qty BETWEEN 1 AND 5),
  price jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_user_event_idx ON public.bookings (user_id, event_id, created_at DESC);
GRANT SELECT ON public.bookings TO authenticated;
GRANT ALL ON public.bookings TO service_role;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own bookings" ON public.bookings FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- Passes
CREATE TABLE public.passes (
  id text PRIMARY KEY,
  booking_id text NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  event_id text NOT NULL,
  section_id text NOT NULL,
  seat text NOT NULL,
  face_price numeric(10,2) NOT NULL CHECK (face_price > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','listed','resold')),
  listed_at timestamptz,
  refund_amount numeric(10,2),
  refund_method text,
  refund_ref text,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX passes_user_event_idx ON public.passes (user_id, event_id);
CREATE INDEX passes_booking_idx ON public.passes (booking_id);
CREATE UNIQUE INDEX passes_one_listed_idx ON public.passes (user_id, event_id) WHERE status = 'listed';
GRANT SELECT ON public.passes TO authenticated;
GRANT ALL ON public.passes TO service_role;
ALTER TABLE public.passes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own passes" ON public.passes FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- Pass history
CREATE TABLE public.pass_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pass_id text NOT NULL REFERENCES public.passes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('issued','listed','withdrawn','matched')),
  amount numeric(10,2),
  ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pass_events_user_idx ON public.pass_events (user_id, created_at DESC);
CREATE INDEX pass_events_pass_idx ON public.pass_events (pass_id);
GRANT SELECT ON public.pass_events TO authenticated;
GRANT ALL ON public.pass_events TO service_role;
ALTER TABLE public.pass_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own pass history" ON public.pass_events FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- Trip preferences: fixed fields only, so nothing like a position can be stored.
CREATE TABLE public.trip_preferences (
  user_id uuid NOT NULL,
  event_id text NOT NULL CHECK (event_id ~ '^[a-z0-9-]{1,40}$'),
  area_id text NOT NULL CHECK (area_id IN ('vashi','panvel','thane','andheri','manual')),
  manual_min integer NOT NULL CHECK (manual_min BETWEEN 5 AND 300),
  mode text NOT NULL CHECK (mode IN ('local','cab','metro','bus','car','bike')),
  security_min integer NOT NULL CHECK (security_min BETWEEN 0 AND 120),
  traffic text NOT NULL CHECK (traffic IN ('light','normal','heavy')),
  ticket_pickup boolean NOT NULL DEFAULT false,
  overrun_min integer NOT NULL CHECK (overrun_min BETWEEN 0 AND 180),
  group_size integer NOT NULL CHECK (group_size BETWEEN 1 AND 20),
  travel_id text CHECK (travel_id ~ '^[A-Za-z0-9_-]{1,24}$'),
  meetup_id text NOT NULL CHECK (meetup_id ~ '^[A-Za-z0-9_-]{1,24}$'),
  start_id text NOT NULL CHECK (start_id ~ '^[A-Za-z0-9_-]{1,24}$'),
  dest_type text CHECK (dest_type IN ('cat','place')),
  dest_id text CHECK (dest_id ~ '^[A-Za-z0-9_-]{1,24}$'),
  step_free boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
GRANT SELECT, INSERT, UPDATE ON public.trip_preferences TO authenticated;
GRANT ALL ON public.trip_preferences TO service_role;
ALTER TABLE public.trip_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own trip preferences" ON public.trip_preferences FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Users add own trip preferences" ON public.trip_preferences FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users change own trip preferences" ON public.trip_preferences FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

-- Checked actions. Only the app's server may run them, after it has verified who is signed in.
CREATE FUNCTION public.book_tickets(p_user uuid, p_event text, p_section text, p_qty integer, p_price jsonb, p_face numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_used integer;
  v_id text;
  v_row text;
  v_base integer;
BEGIN
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'qty');
  END IF;
  -- One buyer's orders for one event run one at a time, so the limit cannot be passed by parallel orders.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_event, 0));
  SELECT count(*) INTO v_used FROM public.passes WHERE user_id = p_user AND event_id = p_event;
  IF v_used + p_qty > 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'limit', 'used', v_used);
  END IF;
  v_id := 'EA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_row := chr(65 + floor(random() * 9)::int);
  v_base := 11 + floor(random() * 20)::int;
  INSERT INTO public.bookings (id, user_id, event_id, section_id, qty, price)
  VALUES (v_id, p_user, p_event, p_section, p_qty, p_price);
  INSERT INTO public.passes (id, booking_id, user_id, event_id, section_id, seat, face_price)
  SELECT v_id || '-' || i, v_id, p_user, p_event, p_section, 'Row ' || v_row || ' · Seat ' || (v_base + i - 1), p_face
  FROM generate_series(1, p_qty) AS i;
  INSERT INTO public.pass_events (pass_id, user_id, kind, amount)
  SELECT v_id || '-' || i, p_user, 'issued', p_face FROM generate_series(1, p_qty) AS i;
  RETURN jsonb_build_object('ok', true, 'booking_id', v_id);
END $$;

CREATE FUNCTION public.list_pass(p_user uuid, p_pass text, p_show_start timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v public.passes%ROWTYPE;
BEGIN
  SELECT * INTO v FROM public.passes WHERE id = p_pass AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'missing'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || v.event_id, 0));
  SELECT * INTO v FROM public.passes WHERE id = p_pass AND user_id = p_user;
  IF v.status = 'resold' THEN RETURN jsonb_build_object('ok', false, 'code', 'resold'); END IF;
  IF v.status = 'listed' THEN RETURN jsonb_build_object('ok', false, 'code', 'already'); END IF;
  IF EXISTS (SELECT 1 FROM public.passes WHERE user_id = p_user AND event_id = v.event_id AND status = 'listed') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'one');
  END IF;
  IF now() >= p_show_start THEN RETURN jsonb_build_object('ok', false, 'code', 'closed'); END IF;
  UPDATE public.passes SET status = 'listed', listed_at = now() WHERE id = p_pass;
  INSERT INTO public.pass_events (pass_id, user_id, kind, amount) VALUES (p_pass, p_user, 'listed', v.face_price);
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.withdraw_pass(p_user uuid, p_pass text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.passes SET status = 'active', listed_at = NULL
  WHERE id = p_pass AND user_id = p_user AND status = 'listed';
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_listed'); END IF;
  INSERT INTO public.pass_events (pass_id, user_id, kind) VALUES (p_pass, p_user, 'withdrawn');
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.settle_pass(p_user uuid, p_pass text, p_delay_seconds integer, p_method text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ref text := 'RF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_amount numeric;
BEGIN
  -- Status moves from listed to resold in one statement, so a pass is refunded at most once.
  UPDATE public.passes
  SET status = 'resold', refund_amount = face_price, refund_method = p_method, refund_ref = v_ref, refunded_at = now()
  WHERE id = p_pass AND user_id = p_user AND status = 'listed' AND refunded_at IS NULL
    AND listed_at <= now() - make_interval(secs => p_delay_seconds)
  RETURNING face_price INTO v_amount;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_due'); END IF;
  INSERT INTO public.pass_events (pass_id, user_id, kind, amount, ref) VALUES (p_pass, p_user, 'matched', v_amount, v_ref);
  RETURN jsonb_build_object('ok', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.book_tickets(uuid, text, text, integer, jsonb, numeric) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.list_pass(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.withdraw_pass(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.settle_pass(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_tickets(uuid, text, text, integer, jsonb, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_pass(uuid, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_pass(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_pass(uuid, text, integer, text) TO service_role;