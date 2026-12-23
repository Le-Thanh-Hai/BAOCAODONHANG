CREATE TABLE write_guards (id TEXT PRIMARY KEY, ok INTEGER NOT NULL CHECK(ok=1));
CREATE INDEX import_expiry ON import_jobs(expires_at);
CREATE INDEX oauth_expiry ON oauth_states(expires_at);
