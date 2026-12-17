-- One row, replaced by every update; days is a JSON array of weekdays, to_time may be 24:00
CREATE TABLE working_time (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  days TEXT NOT NULL,
  from_time TEXT NOT NULL,
  to_time TEXT NOT NULL
) STRICT;
