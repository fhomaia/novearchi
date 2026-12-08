-- Secret links to an attached file of a project (the proposal sent by email or WhatsApp). The link
-- opens only that file, without signing in, at admin.9arquitetura.com.br/p/<token>; it stops
-- working when the file is replaced or removed, or the project is deleted.
CREATE TABLE file_shares (
  token TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX file_shares_file ON file_shares (project_id, file_id);
