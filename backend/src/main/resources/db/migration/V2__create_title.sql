-- The id and the kind belong to the Owner's reel. Everything else is from TMDB, whose terms limit how long it may be kept,
-- so it can be missing.
CREATE TABLE title (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT NOT NULL CHECK (kind IN ('series', 'film')),
    tmdb_id    INTEGER NOT NULL,
    name       TEXT,
    year       INTEGER,
    status     TEXT,    -- in the words of TMDB, such as Returning Series
    runtime    INTEGER, -- minutes, of a film only
    fetched_at INTEGER, -- seconds since the Unix epoch
    -- TMDB counts series and films separately, so one of each may have the same number.
    UNIQUE (kind, tmdb_id)
);

CREATE TABLE season (
    title_id INTEGER NOT NULL REFERENCES title (id) ON DELETE CASCADE,
    number   INTEGER NOT NULL CHECK (number > 0), -- season 0 is where TMDB keeps specials
    air_date TEXT, -- ISO date of the first episode
    PRIMARY KEY (title_id, number)
);

CREATE TABLE episode (
    title_id INTEGER NOT NULL,
    season   INTEGER NOT NULL,
    number   INTEGER NOT NULL,
    air_date TEXT,    -- ISO date
    runtime  INTEGER, -- minutes
    PRIMARY KEY (title_id, season, number),
    FOREIGN KEY (title_id, season) REFERENCES season (title_id, number) ON DELETE CASCADE
);

-- Posters have their own table, so listing Titles never reads the images. Each has its own time, because fetching a poster
-- can fail when fetching the rest does not.
CREATE TABLE poster (
    title_id   INTEGER PRIMARY KEY REFERENCES title (id) ON DELETE CASCADE,
    type       TEXT NOT NULL,   -- media type, such as image/jpeg
    image      BLOB NOT NULL,
    fetched_at INTEGER NOT NULL -- seconds since the Unix epoch
);
