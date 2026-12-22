-- Optional library filters. Existing annual dates and Ready flags remain authoritative.
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.daily_themes
  ADD COLUMN theme_season text CHECK (theme_season IN ('all-year','spring','summer','autumn','winter')),
  ADD COLUMN theme_occasion text CHECK (theme_occasion IN ('none','christmas','halloween','valentine','easter','new-year','other')),
  ADD COLUMN seasonal_artwork jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(seasonal_artwork) = 'array');
NOTIFY pgrst, 'reload schema';
