-- Start and end in Unix seconds. No id: bookings never overlap, so no two share a start.
CREATE TABLE bookings (
  start_time INTEGER NOT NULL,
  end_time INTEGER NOT NULL,
  event_type_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  comment TEXT
) STRICT;
