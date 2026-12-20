-- Run once with the migration role, never as part of a browser request.
BEGIN;
CREATE SCHEMA IF NOT EXISTS jbu_ops;
CREATE TABLE IF NOT EXISTS jbu_ops.control (
  service text PRIMARY KEY CHECK (service IN ('ai','places','transit','bus')),
  paused boolean NOT NULL DEFAULT false,
  last_notice timestamptz,
  last_blocked timestamptz
);
INSERT INTO jbu_ops.control (service) VALUES ('ai'),('places'),('transit'),('bus')
  ON CONFLICT (service) DO NOTHING;

-- A reservation is retained even on an upstream timeout. No transcript, prompt,
-- raw identity, room, address, photograph, key or session cookie is stored.
CREATE TABLE IF NOT EXISTS jbu_ops.reservation (
  service text NOT NULL REFERENCES jbu_ops.control(service),
  subject varchar(43) NOT NULL,
  request_id varchar(64) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('draft','week','recheck','live','lookup')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  micro_usd bigint NOT NULL CHECK (micro_usd >= 0),
  PRIMARY KEY(service,subject,request_id)
);
CREATE INDEX IF NOT EXISTS idx_jbu_reservation_time ON jbu_ops.reservation(service,created_at);
-- A short-lived private work queue for crash recovery. Delete on final
-- acknowledgement or retention timeout. The remote identifier is server-only.
CREATE TABLE IF NOT EXISTS jbu_ops.live_guard (
  subject varchar(43) NOT NULL,
  request_id varchar(64) NOT NULL,
  provider_id varchar(256) NOT NULL CHECK (length(provider_id) >= 6 AND provider_id ~ '^[A-Za-z0-9_-]+$'),
  deadline timestamptz NOT NULL,
  retry_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY(subject,request_id)
);
CREATE INDEX IF NOT EXISTS idx_jbu_guard_retry ON jbu_ops.live_guard(retry_at);
COMMIT;
