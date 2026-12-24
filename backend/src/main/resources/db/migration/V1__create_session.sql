-- Only a hash of the token is stored, so a leaked database does not leak usable sessions.
CREATE TABLE session (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL -- seconds since the Unix epoch
);
