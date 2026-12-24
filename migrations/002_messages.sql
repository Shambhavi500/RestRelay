-- Structured messages from hosts. No contact details or free-text notes.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  epoch TEXT NOT NULL,
  graph_id TEXT,
  stop_id TEXT,
  shop TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('offer','remove')),
  start_min INTEGER CHECK (start_min BETWEEN 0 AND 1439),
  end_min INTEGER CHECK (end_min BETWEEN 0 AND 1439),
  state TEXT NOT NULL CHECK (state IN ('open','done')),
  recorded_utc TEXT NOT NULL,
  CHECK (kind = 'remove' OR (start_min IS NOT NULL AND end_min IS NOT NULL AND start_min < end_min))
);
