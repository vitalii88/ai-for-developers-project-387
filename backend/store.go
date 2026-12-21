package main

import (
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

// Numbered schema files; a new one gets the next number, applied ones never change
//
//go:embed migrations/*.sql
var migrations embed.FS

// openDB opens dataDir/app.db, creating it if needed, and brings its schema up to date
func openDB(dataDir string) (*sql.DB, error) {
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return nil, err
	}
	// _txlock=immediate makes every transaction BEGIN IMMEDIATE
	db, err := sql.Open("sqlite", "file:"+filepath.Join(dataDir, "app.db")+"?_txlock=immediate")
	if err != nil {
		return nil, err
	}
	// One connection: inside a transaction, query through the tx, or the query waits for itself forever
	db.SetMaxOpenConns(1)
	if err := migrate(db); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("migrate %s: %w", dataDir, err)
	}
	return db, nil
}

// A seed runs in the step that applies its schema file, so a database made before that file gets its data too
var seeds = map[int]func(*sql.Tx) error{1: seedEventTypes, 2: seedWorkingTime}

// migrate applies the files numbered above PRAGMA user_version and their seeds
func migrate(db *sql.DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var version int
	if err := tx.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	names, err := fs.Glob(migrations, "migrations/*.sql") // sorted, so 0002_ comes after 0001_
	if err != nil {
		return err
	}
	for _, name := range names {
		var n int
		if _, err := fmt.Sscanf(path.Base(name), "%d_", &n); err != nil {
			return fmt.Errorf("%s: name must start with its number: %w", name, err)
		}
		if n <= version {
			continue
		}
		schema, err := migrations.ReadFile(name)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(schema)); err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		// PRAGMA takes no bind parameters; n is a parsed int
		if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", n)); err != nil {
			return err
		}
		if seed := seeds[n]; seed != nil {
			if err := seed(tx); err != nil {
				return fmt.Errorf("%s seed: %w", name, err)
			}
		}
	}
	return tx.Commit()
}

func seedEventTypes(tx *sql.Tx) error {
	_, err := tx.Exec(
		"INSERT INTO event_types (id, title, description, duration_minutes) VALUES (?, ?, ?, ?)",
		"intro-call", "Знакомство", "Короткий звонок, чтобы познакомиться и обсудить вашу задачу.", 30,
	)
	return err
}

// Its own INSERT, not saveWorkingTime: it runs against the table as schema file 2 made it, whatever later files change
func seedWorkingTime(tx *sql.Tx) error {
	_, err := tx.Exec(
		"INSERT INTO working_time (id, days, from_time, to_time) VALUES (1, ?, ?, ?)",
		`["mon","tue","wed","thu","fri"]`, "09:00", "18:00",
	)
	return err
}

func loadEventType(ctx context.Context, q querier, id string) (api.EventType, error) {
	t := api.EventType{Id: id}
	err := q.QueryRowContext(ctx, "SELECT title, description, duration_minutes FROM event_types WHERE id = ?", id).
		Scan(&t.Title, &t.Description, &t.DurationMinutes)
	return t, err
}

// ownerTimeZone is where the working hours and every date and time of the service are counted
const ownerTimeZone = "America/New_York"

// The database or a transaction: inside a transaction, read through it, or the read waits for its one connection
type querier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// loadBookedTime reads the bookings of every type that end after now: only they can overlap a slot that starts later
func loadBookedTime(ctx context.Context, q querier, now time.Time) ([]interval, error) {
	rows, err := q.QueryContext(ctx, "SELECT start_time, end_time FROM bookings WHERE end_time > ?", now.Unix())
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var booked []interval
	for rows.Next() {
		var start, end int64
		if err := rows.Scan(&start, &end); err != nil {
			return nil, err
		}
		booked = append(booked, interval{time.Unix(start, 0), time.Unix(end, 0)})
	}
	return booked, rows.Err()
}

// end_time > now, as in loadBookedTime: a booking under way still takes its time, so it is still upcoming
func loadUpcomingBookings(ctx context.Context, q querier, now time.Time) ([]api.Booking, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT b.start_time, b.end_time, b.name, b.email, b.phone, b.comment, t.id, t.title, t.description, t.duration_minutes
		FROM bookings b JOIN event_types t ON t.id = b.event_type_id
		WHERE b.end_time > ? ORDER BY b.start_time`, now.Unix())
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	list := []api.Booking{} // [] rather than null when there are none
	for rows.Next() {
		var b api.Booking
		var start, end int64
		t := &b.EventType
		if err := rows.Scan(&start, &end, &b.Name, &b.Email, &b.Phone, &b.Comment, &t.Id, &t.Title, &t.Description, &t.DurationMinutes); err != nil {
			return nil, err
		}
		b.Start, b.End = time.Unix(start, 0).In(ownerLocation), time.Unix(end, 0).In(ownerLocation)
		list = append(list, b)
	}
	return list, rows.Err()
}

// saveWorkingTime writes w as the one working time row; the caller validates it first
func saveWorkingTime(ctx context.Context, q querier, w api.WorkingTimeInput) error {
	days, err := json.Marshal(w.Days)
	if err != nil {
		return err
	}
	// A string, not []byte: the driver would bind bytes as a BLOB, which the STRICT TEXT column refuses
	_, err = q.ExecContext(ctx, "INSERT OR REPLACE INTO working_time (id, days, from_time, to_time) VALUES (1, ?, ?, ?)",
		string(days), w.From, w.To)
	return err
}

// saveBooking writes b with its end; the caller validates b and checks its slot first
func saveBooking(ctx context.Context, q querier, eventTypeID string, b api.BookingInput, end time.Time) error {
	_, err := q.ExecContext(ctx,
		"INSERT INTO bookings (start_time, end_time, event_type_id, name, email, phone, comment) VALUES (?, ?, ?, ?, ?, ?, ?)",
		b.Start.Unix(), end.Unix(), eventTypeID, b.Name, b.Email, b.Phone, b.Comment)
	return err
}

// loadWorkingTime reads the owner's working time, days in week order
func loadWorkingTime(ctx context.Context, q querier) (api.WorkingTime, error) {
	w := api.WorkingTime{TimeZone: ownerTimeZone}
	var days string
	if err := q.QueryRowContext(ctx, "SELECT days, from_time, to_time FROM working_time").Scan(&days, &w.From, &w.To); err != nil {
		return w, err
	}
	return w, json.Unmarshal([]byte(days), &w.Days)
}
