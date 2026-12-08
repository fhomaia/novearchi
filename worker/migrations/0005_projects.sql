-- Projects of the office, moved through the stages of src/projects/stages.ts on a kanban board.
-- Separate from briefings: a briefing has no stages, only a status from its dates.
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  -- what the office calls the project, e.g. "Apartamento Lourdes"
  nome TEXT NOT NULL,
  cliente TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  endereco TEXT NOT NULL DEFAULT '',
  -- stage id and when the project entered it
  etapa TEXT NOT NULL,
  etapa_desde TEXT NOT NULL,
  -- order inside the stage column, smallest on top; moves pick a value between the neighbours
  posicao REAL NOT NULL,
  -- optional stages this project goes through: city approval, construction follow-up
  aprovacao INTEGER NOT NULL DEFAULT 0,
  obra INTEGER NOT NULL DEFAULT 0,
  -- fields of each stage, {"proposta": {"valor": 120000, ...}, ...}; the fields live in stages.ts
  dados TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX projects_etapa ON projects (etapa, posicao);
