-- Where the client came from (src/projects/stages.ts ORIGINS) and, for a referral or "Outro",
-- who referred them or what it was
ALTER TABLE projects ADD COLUMN origem TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN origem_detalhe TEXT NOT NULL DEFAULT '';
