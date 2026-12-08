-- The office's Google account connected to the admin (one at most) and the calendar the admin made in it
CREATE TABLE google_calendar (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  email TEXT NOT NULL,
  -- Encrypted (AES-GCM, key from GOOGLE_CLIENT_SECRET): database backups don't carry a usable token
  refresh_token TEXT NOT NULL,
  calendar_id TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  connected_by TEXT NOT NULL,
  -- Permissions Google gave (space-separated); calendar.readonly lets the admin show the account's other calendars
  scopes TEXT NOT NULL DEFAULT '',
  -- Ids of the account's own calendars shown (read-only) in the admin's calendar, as a JSON array
  shown_calendars TEXT NOT NULL DEFAULT '[]',
  last_error TEXT,
  last_error_at TEXT
);

-- Each appointment of a project (stage.field) and its event in that calendar; hash says what it was sent as
CREATE TABLE google_events (
  project_id TEXT NOT NULL,
  slot TEXT NOT NULL,
  event_id TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (project_id, slot)
);
