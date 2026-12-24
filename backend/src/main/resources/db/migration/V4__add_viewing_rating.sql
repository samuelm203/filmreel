-- Whole stars; missing while the Viewing is unrated. If a rated Viewing goes on with new seasons, its Rating stays here, but
-- does not count until it is finished again.
ALTER TABLE viewing ADD COLUMN rating INTEGER CHECK (rating BETWEEN 1 AND 5);
