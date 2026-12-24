-- A name the Owner gave, for a Title that TMDB no longer has. It is not from TMDB, so it may stay for good.
ALTER TABLE title ADD COLUMN own_name TEXT;
-- Whether TMDB said, when last asked, that it does not have the Title.
ALTER TABLE title ADD COLUMN gone INTEGER NOT NULL DEFAULT 0 CHECK (gone IN (0, 1));
-- When to ask TMDB again after it could not be had completely, in seconds since the Unix epoch; missing if the last time worked.
ALTER TABLE title ADD COLUMN retry_at INTEGER;
