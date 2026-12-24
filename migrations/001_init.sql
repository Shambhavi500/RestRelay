CREATE TABLE graphs (
  graph_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('simulation','field')),
  epoch TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  zone TEXT NOT NULL,
  local_date TEXT NOT NULL,
  frozen_minute INTEGER,
  fixture_version TEXT NOT NULL,
  topology_json TEXT NOT NULL
);

CREATE TABLE offers (
  graph_id TEXT NOT NULL REFERENCES graphs(graph_id),
  stop_id TEXT NOT NULL,
  local_date TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN
    ('pending','approved','held','rejected','withdrawn','disputed')),
  start_min INTEGER CHECK (start_min BETWEEN 0 AND 1439),
  end_min INTEGER CHECK (end_min BETWEEN 0 AND 1439),
  expires_min INTEGER CHECK (expires_min BETWEEN 0 AND 1439),
  permission INTEGER CHECK (permission IN (0,1)),
  purchase INTEGER CHECK (purchase IN (0,1)),
  disputed INTEGER NOT NULL CHECK (disputed IN (0,1)),
  evidence_ref TEXT,
  consent_ref TEXT,
  PRIMARY KEY (graph_id,stop_id,local_date),
  CHECK (state <> 'approved' OR (
    permission IS 1 AND purchase IS 0 AND disputed IS 0
    AND start_min IS NOT NULL AND end_min IS NOT NULL
    AND expires_min IS NOT NULL AND start_min < end_min
    AND expires_min > start_min
    AND length(trim(coalesce(evidence_ref,''))) > 0
    AND length(trim(coalesce(consent_ref,''))) > 0
  ))
);

CREATE TABLE review_events (
  graph_id TEXT NOT NULL REFERENCES graphs(graph_id),
  epoch TEXT NOT NULL,
  revision INTEGER NOT NULL,
  stop_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_state TEXT NOT NULL,
  next_state TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  evidence_ref TEXT,
  recorded_utc TEXT NOT NULL,
  PRIMARY KEY (graph_id,epoch,revision)
);
