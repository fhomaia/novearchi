-- One row per submitted briefing. `answers` is the full JSON the client sent (already
-- filtered to known questions); the contact columns are copies for listing and search.
CREATE TABLE briefings (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  telefone TEXT NOT NULL,
  answers TEXT NOT NULL,
  -- pending, sent or failed: whether the office email with the PDF went out
  email_status TEXT NOT NULL DEFAULT 'pending',
  email_error TEXT
);

CREATE INDEX briefings_created_at ON briefings (created_at);
