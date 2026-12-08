-- Appointments made straight in the admin's calendar, outside the projects' fields; they go to Google
-- Calendar like the projects' ones
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  created_by TEXT NOT NULL,
  titulo TEXT NOT NULL,
  -- 2026-12-10T15:30/17:00, or 2026-12-10 for a whole day (same format as the projects' appointments)
  quando TEXT NOT NULL,
  local TEXT NOT NULL DEFAULT '',
  notas TEXT NOT NULL DEFAULT '',
  -- Emails invited to its Google event, comma-separated
  convidados TEXT NOT NULL DEFAULT '',
  -- Optional: the project it is about
  project_id TEXT
);
CREATE INDEX events_quando ON events (quando);
