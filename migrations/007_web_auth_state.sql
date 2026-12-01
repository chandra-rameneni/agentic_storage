CREATE TABLE occupancy.web_auth_state (
    kind text NOT NULL CHECK (kind IN ('attempt', 'session')),
    id_hash bytea NOT NULL,
    payload jsonb NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (kind, id_hash)
);
CREATE INDEX web_auth_state_expiry ON occupancy.web_auth_state (expires_at);
GRANT SELECT, INSERT, DELETE ON occupancy.web_auth_state TO occupancy_setup;
