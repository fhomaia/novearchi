-- Contracts sent for e-signature through Assinafy: who signs, who already did, the signed copy
CREATE TABLE signatures (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  -- The contract file sent (a file of the project's contract stage)
  file_id TEXT NOT NULL,
  -- Assinafy's document and assignment
  document_id TEXT NOT NULL UNIQUE,
  assignment_id TEXT,
  -- pending | signed | rejected | cancelled | expired | failed
  status TEXT NOT NULL,
  -- JSON: [{ id (Assinafy signer), name, email, cpf, url, signed_at }]
  signers TEXT NOT NULL,
  -- The certified copy, once every signer signed, kept as a file of the project
  signed_file_id TEXT,
  -- Something happened the office hasn't seen yet (someone signed, all signed, refused)
  unseen INTEGER NOT NULL DEFAULT 0,
  event_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX signatures_project ON signatures (project_id, created_at);

-- The webhook endpoint registered at Assinafy, with its signing secret (encrypted)
CREATE TABLE assinafy_webhook (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  endpoint_id TEXT NOT NULL,
  secret TEXT NOT NULL,
  created_at TEXT NOT NULL
);
