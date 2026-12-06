-- Briefings start in the admin area: the office registers the client and sends a personal link
-- (token). The row waits with no answers until the client submits the form through that link.
-- SQLite can't drop NOT NULL from `answers`, so the table is rebuilt.
CREATE TABLE briefings_new (
  id TEXT PRIMARY KEY,
  -- secret part of the personal link; null for briefings received before personal links
  token TEXT UNIQUE,
  created_at TEXT NOT NULL,
  -- when someone in the office sent (or copied) the link
  sent_at TEXT,
  answered_at TEXT,
  -- when the answered briefing was first opened in the admin area (drives the "new" badge)
  seen_at TEXT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '',
  -- full JSON the client sent, null until answered
  answers TEXT,
  -- pending, sent or failed: whether the office email with the PDF went out
  email_status TEXT NOT NULL DEFAULT 'pending',
  email_error TEXT,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);

INSERT INTO briefings_new (id, created_at, answered_at, nome, email, telefone, answers, email_status, email_error)
SELECT id, created_at, created_at, nome, email, telefone, answers, email_status, email_error FROM briefings;

DROP TABLE briefings;
ALTER TABLE briefings_new RENAME TO briefings;
CREATE INDEX briefings_created_at ON briefings (created_at);
