-- Earlier contracts of a project, kept when a new one replaces them (all signed, then terms changed)
CREATE TABLE contract_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  -- JSON FileRef of the contract sent, and of the signed copy (or null)
  file TEXT NOT NULL,
  signed_file TEXT,
  -- JSON: [{ name, email, cpf, signed }]
  signers TEXT NOT NULL DEFAULT '[]',
  envio TEXT NOT NULL DEFAULT '',
  enviado TEXT NOT NULL DEFAULT '',
  assinado TEXT NOT NULL DEFAULT '',
  archived_at TEXT NOT NULL,
  archived_by TEXT NOT NULL
);
CREATE INDEX contract_versions_project ON contract_versions (project_id, archived_at);
