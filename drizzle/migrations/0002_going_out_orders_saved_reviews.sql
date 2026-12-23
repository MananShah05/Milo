CREATE TABLE public.orders (
  id text PRIMARY KEY,
  user_id uuid NOT NULL,
  idem_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('movie','event','dining','store','stream','gift','membership')),
  listing_id text NOT NULL,
  title text NOT NULL,
  city text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric NOT NULL CHECK (subtotal >= 0),
  fees numeric NOT NULL DEFAULT 0 CHECK (fees >= 0),
  discount numeric NOT NULL DEFAULT 0 CHECK (discount >= 0),
  gift_applied numeric NOT NULL DEFAULT 0 CHECK (gift_applied >= 0),
  gift_code text,
  total numeric NOT NULL CHECK (total >= 0),
  qty integer NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 20),
  event_key text,
  coupon text,
  benefits text[] NOT NULL DEFAULT '{}',
  starts_at timestamptz,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
  refund_amount numeric,
  refund_ref text,
  cancelled_at timestamptz,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idem_key)
);
CREATE INDEX orders_user_created_idx ON public.orders (user_id, created_at DESC);
CREATE INDEX orders_user_event_idx ON public.orders (user_id, event_key);

CREATE TABLE public.order_seats (
  show_key text NOT NULL,
  seat text NOT NULL,
  order_id text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  PRIMARY KEY (show_key, seat)
);
CREATE INDEX order_seats_order_idx ON public.order_seats (order_id);
CREATE INDEX order_seats_user_idx ON public.order_seats (user_id);

CREATE TABLE public.gift_vouchers (
  code text PRIMARY KEY,
  user_id uuid NOT NULL,
  order_id text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  balance numeric NOT NULL,
  recipient text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (balance >= 0 AND balance <= amount)
);
CREATE INDEX gift_vouchers_user_idx ON public.gift_vouchers (user_id, created_at DESC);
CREATE INDEX gift_vouchers_order_idx ON public.gift_vouchers (order_id);

CREATE TABLE public.saved_items (
  user_id uuid NOT NULL,
  listing_id text NOT NULL CHECK (length(listing_id) BETWEEN 1 AND 40),
  remind boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE public.reviews (
  user_id uuid NOT NULL,
  listing_id text NOT NULL CHECK (length(listing_id) BETWEEN 1 AND 40),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE public.support_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  order_id text CHECK (order_id IS NULL OR length(order_id) <= 40),
  topic text NOT NULL CHECK (topic IN ('booking','refund','venue','payment','other')),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_requests_user_idx ON public.support_requests (user_id, created_at DESC);

REVOKE ALL ON public.orders, public.order_seats, public.gift_vouchers, public.saved_items, public.reviews, public.support_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.orders, public.order_seats, public.gift_vouchers, public.saved_items, public.reviews, public.support_requests TO service_role;
GRANT SELECT ON public.orders, public.order_seats, public.gift_vouchers TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.saved_items TO authenticated;
GRANT UPDATE (remind) ON public.saved_items TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.reviews TO authenticated;
GRANT UPDATE (rating, body, updated_at) ON public.reviews TO authenticated;
GRANT SELECT, INSERT ON public.support_requests TO authenticated;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own orders" ON public.orders FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users read own seats" ON public.order_seats FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users read own gift vouchers" ON public.gift_vouchers FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users read own saved items" ON public.saved_items FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users add own saved items" ON public.saved_items FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users change own saved items" ON public.saved_items FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users remove own saved items" ON public.saved_items FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users read own reviews" ON public.reviews FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users add own reviews" ON public.reviews FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users change own reviews" ON public.reviews FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users remove own reviews" ON public.reviews FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users read own support requests" ON public.support_requests FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users add own support requests" ON public.support_requests FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.place_order(p_user uuid, p_order jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id text := p_order->>'id';
  v_idem text := p_order->>'idem';
  v_kind text := p_order->>'kind';
  v_qty integer := coalesce((p_order->>'qty')::integer, 1);
  v_event text := p_order->>'event_key';
  v_cap integer := coalesce((p_order->>'cap')::integer, 5);
  v_show text := p_order->>'show_key';
  v_seats text[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_order->'seats', '[]'::jsonb)));
  v_coupon text := p_order->>'coupon';
  v_benefits text[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_order->'benefits', '[]'::jsonb)));
  v_gift text := p_order->>'gift_code';
  v_gift_amt numeric := coalesce((p_order->>'gift_applied')::numeric, 0);
  v_existing text;
  v_used integer;
  v_taken text[];
  v_b text;
  v_limit integer;
  v_n integer;
  v_bal numeric;
BEGIN
  IF p_user IS NULL OR v_id IS NULL OR v_idem IS NULL OR v_kind IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;
  -- One order at a time per account: limits, coupons, benefits and balances are checked without races.
  PERFORM pg_advisory_xact_lock(hashtextextended('orders:' || p_user::text, 0));
  SELECT id INTO v_existing FROM orders WHERE user_id = p_user AND idem_key = v_idem;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'order_id', v_existing, 'duplicate', true);
  END IF;
  IF v_event IS NOT NULL THEN
    -- Cancelled tickets still count towards the limit.
    SELECT coalesce(sum(qty), 0) INTO v_used FROM orders WHERE user_id = p_user AND event_key = v_event;
    IF v_used + v_qty > v_cap THEN
      RETURN jsonb_build_object('ok', false, 'code', 'limit', 'used', v_used);
    END IF;
  END IF;
  IF v_kind = 'membership' AND EXISTS (SELECT 1 FROM orders WHERE user_id = p_user AND kind = 'membership' AND status = 'confirmed' AND created_at > now() - interval '365 days') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'member_already');
  END IF;
  IF v_coupon IS NOT NULL AND coalesce((p_order->>'coupon_once')::boolean, false)
     AND EXISTS (SELECT 1 FROM orders WHERE user_id = p_user AND coupon = v_coupon AND status = 'confirmed') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'coupon_used');
  END IF;
  FOREACH v_b IN ARRAY v_benefits LOOP
    v_limit := (p_order->'benefit_limits'->>v_b)::integer;
    IF v_limit IS NOT NULL THEN
      SELECT count(*) INTO v_n FROM orders
        WHERE user_id = p_user AND status = 'confirmed' AND v_b = ANY (benefits)
          AND created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
      IF v_n >= v_limit THEN
        RETURN jsonb_build_object('ok', false, 'code', 'benefit_used');
      END IF;
    END IF;
  END LOOP;
  IF v_show IS NOT NULL AND cardinality(v_seats) > 0 THEN
    SELECT array_agg(seat) INTO v_taken FROM order_seats WHERE show_key = v_show AND seat = ANY (v_seats);
    IF v_taken IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'seats_taken', 'seats', to_jsonb(v_taken));
    END IF;
  END IF;
  IF v_gift IS NOT NULL AND v_gift_amt > 0 THEN
    SELECT balance INTO v_bal FROM gift_vouchers WHERE code = v_gift AND user_id = p_user FOR UPDATE;
    IF v_bal IS NULL OR v_bal < v_gift_amt THEN
      RETURN jsonb_build_object('ok', false, 'code', 'gift_balance');
    END IF;
    UPDATE gift_vouchers SET balance = balance - v_gift_amt WHERE code = v_gift;
  END IF;
  INSERT INTO orders (id, user_id, idem_key, kind, listing_id, title, city, details, lines, subtotal, fees, discount, gift_applied, gift_code, total, qty, event_key, coupon, benefits, starts_at)
  VALUES (v_id, p_user, v_idem, v_kind, p_order->>'listing_id', p_order->>'title', p_order->>'city',
    coalesce(p_order->'details', '{}'::jsonb), coalesce(p_order->'lines', '[]'::jsonb),
    (p_order->>'subtotal')::numeric, coalesce((p_order->>'fees')::numeric, 0), coalesce((p_order->>'discount')::numeric, 0),
    v_gift_amt, CASE WHEN v_gift_amt > 0 THEN v_gift END, (p_order->>'total')::numeric, v_qty, v_event, v_coupon, v_benefits,
    (p_order->>'starts_at')::timestamptz);
  IF v_show IS NOT NULL AND cardinality(v_seats) > 0 THEN
    INSERT INTO order_seats (show_key, seat, order_id, user_id) SELECT v_show, s, v_id, p_user FROM unnest(v_seats) AS s;
  END IF;
  IF v_kind = 'gift' THEN
    INSERT INTO gift_vouchers (code, user_id, order_id, amount, balance, recipient, message)
    VALUES (p_order->'new_gift'->>'code', p_user, v_id, (p_order->'new_gift'->>'amount')::numeric, (p_order->'new_gift'->>'amount')::numeric,
      coalesce(p_order->'new_gift'->>'recipient', ''), coalesce(p_order->'new_gift'->>'message', ''));
  END IF;
  RETURN jsonb_build_object('ok', true, 'order_id', v_id);
END $$;

CREATE FUNCTION public.cancel_order(p_user uuid, p_order text, p_refund numeric, p_gift_restore numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o orders%ROWTYPE;
  v_ref text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('orders:' || p_user::text, 0));
  SELECT * INTO o FROM orders WHERE id = p_order AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'missing'); END IF;
  IF o.status <> 'confirmed' THEN RETURN jsonb_build_object('ok', false, 'code', 'already'); END IF;
  IF o.redeemed_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'redeemed'); END IF;
  IF o.kind = 'gift' THEN
    IF EXISTS (SELECT 1 FROM gift_vouchers WHERE order_id = o.id AND balance < amount) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'gift_spent');
    END IF;
    UPDATE gift_vouchers SET balance = 0 WHERE order_id = o.id;
  END IF;
  v_ref := 'RF-' || upper(substr(md5(random()::text || p_order), 1, 8));
  UPDATE orders SET status = 'cancelled', cancelled_at = now(), refund_ref = v_ref,
    refund_amount = least(greatest(coalesce(p_refund, 0), 0), o.total) WHERE id = o.id;
  DELETE FROM order_seats WHERE order_id = o.id;
  IF o.gift_code IS NOT NULL AND o.gift_applied > 0 AND coalesce(p_gift_restore, 0) > 0 THEN
    UPDATE gift_vouchers SET balance = least(amount, balance + least(p_gift_restore, o.gift_applied))
      WHERE code = o.gift_code AND user_id = p_user;
  END IF;
  RETURN jsonb_build_object('ok', true, 'refund_ref', v_ref);
END $$;

CREATE FUNCTION public.redeem_order(p_user uuid, p_order text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'missing'); END IF;
  IF o.kind <> 'store' THEN RETURN jsonb_build_object('ok', false, 'code', 'not_voucher'); END IF;
  IF o.status <> 'confirmed' THEN RETURN jsonb_build_object('ok', false, 'code', 'already'); END IF;
  IF o.redeemed_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'redeemed'); END IF;
  IF o.starts_at IS NOT NULL AND o.starts_at < now() THEN RETURN jsonb_build_object('ok', false, 'code', 'expired'); END IF;
  UPDATE orders SET redeemed_at = now() WHERE id = o.id;
  RETURN jsonb_build_object('ok', true);
END $$;

REVOKE ALL ON FUNCTION public.place_order(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order(uuid, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_order(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_order(uuid, text, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_order(uuid, text) TO service_role;