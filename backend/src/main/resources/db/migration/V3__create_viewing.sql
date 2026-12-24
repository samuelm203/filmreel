-- One pass through a Title. Its dates are those of its Stretches, and it is in progress while its last one is.
CREATE TABLE viewing (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    title_id INTEGER NOT NULL REFERENCES title (id) ON DELETE CASCADE,
    UNIQUE (id, title_id) -- for the reference below
);
CREATE INDEX viewing_by_title ON viewing (title_id);

CREATE TABLE stretch (
    viewing_id   INTEGER NOT NULL,
    title_id     INTEGER NOT NULL, -- that of the Viewing, repeated for the index below
    number       INTEGER NOT NULL CHECK (number > 0),
    started_on   TEXT,    -- ISO date; only a finished Stretch may lack it, when the start is unknown
    finished_on  TEXT,    -- ISO date, or only a year; missing while in progress
    first_season INTEGER CHECK (first_season > 0), -- of a series only
    last_season  INTEGER, -- known once finished, unless no season of the series had started airing
    PRIMARY KEY (viewing_id, number),
    FOREIGN KEY (viewing_id, title_id) REFERENCES viewing (id, title_id) ON DELETE CASCADE,
    CHECK (started_on IS NOT NULL OR finished_on IS NOT NULL),
    -- Whoever knows only the year does not know the start.
    CHECK (started_on IS NULL OR finished_on IS NULL OR (length(finished_on) = 10 AND finished_on >= started_on)),
    CHECK (last_season IS NULL OR (finished_on IS NOT NULL AND first_season IS NOT NULL AND last_season >= first_season))
);
-- A Title has at most one Viewing in progress.
CREATE UNIQUE INDEX one_viewing_in_progress_per_title ON stretch (title_id) WHERE finished_on IS NULL;
