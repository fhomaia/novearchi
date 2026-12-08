-- Google invitations sent by hand ("Enviar convite"). Saving never emails guests: an appointment's guests
-- get Google's invitation only when someone clicks the button, and the event in Google keeps the time and
-- guests they were told (snapshot) until "Enviar atualização". Owner and slot as in google_events.
CREATE TABLE invites (
  owner TEXT NOT NULL,
  slot TEXT NOT NULL,
  -- {start, end, attendees} of the Google event as sent
  snapshot TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  sent_by TEXT NOT NULL,
  PRIMARY KEY (owner, slot)
);
