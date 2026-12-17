-- Types are never deleted, so rowid order is creation order
CREATE TABLE event_types (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL
) STRICT;
