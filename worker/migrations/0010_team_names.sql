-- Names of the team members as Google gives them at sign-in, so the calendar's legend can say who is who
CREATE TABLE team_names (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
