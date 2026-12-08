-- A briefing sent from a project's Levantamento stage belongs to it: a project can have several (one
-- per family member). Briefings made in the Briefings page have none.
ALTER TABLE briefings ADD COLUMN project_id TEXT;
CREATE INDEX briefings_project ON briefings (project_id);
