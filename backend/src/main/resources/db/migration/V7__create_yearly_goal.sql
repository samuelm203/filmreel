CREATE TABLE yearly_goal (
    year     INTEGER NOT NULL,
    kind     TEXT NOT NULL CHECK (kind IN ('series', 'film')),
    viewings INTEGER NOT NULL CHECK (viewings BETWEEN 1 AND 1000),
    PRIMARY KEY (year, kind)
);
