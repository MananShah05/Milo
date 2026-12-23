ALTER TABLE public.solo_optins ADD COLUMN slot text NOT NULL DEFAULT '' CHECK (char_length(slot) <= 60);
COMMENT ON COLUMN public.solo_optins.slot IS 'Venue and start time the opt-in is for (venue@HH:MM). Empty on rows from before slots existed; those match nobody.';
CREATE INDEX solo_optins_slot_idx ON public.solo_optins (listing_id, occurrence, slot);