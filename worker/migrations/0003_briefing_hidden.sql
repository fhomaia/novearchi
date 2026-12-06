-- Questions the office chose not to ask in a briefing: JSON array of question ids
ALTER TABLE briefings ADD COLUMN hidden TEXT NOT NULL DEFAULT '[]';
