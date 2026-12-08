-- How the form and the invite greet the client ("Ana e Pedro" for a couple); empty means the
-- first word of `nome`, which stays the name the office lists the briefing under
ALTER TABLE briefings ADD COLUMN saudacao TEXT NOT NULL DEFAULT '';
