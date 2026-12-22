-- Ecclesia keeps its own media, titles, captions and publication workflow.
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.ecclesia_themes
  ADD COLUMN theme_season text CHECK (theme_season IN ('all-year','spring','summer','autumn','winter')),
  ADD COLUMN theme_occasion text CHECK (theme_occasion IN ('none','christmas','halloween','valentine','easter','new-year','other'));
NOTIFY pgrst, 'reload schema';
