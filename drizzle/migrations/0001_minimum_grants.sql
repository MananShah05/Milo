REVOKE ALL ON public.profiles, public.bookings, public.passes, public.pass_events, public.trip_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles, public.bookings, public.passes, public.pass_events TO authenticated;
GRANT UPDATE (display_name) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.trip_preferences TO authenticated;
GRANT USAGE ON SEQUENCE public.pass_events_id_seq TO service_role;