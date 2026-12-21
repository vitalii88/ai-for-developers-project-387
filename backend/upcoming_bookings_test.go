package main

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"sync/atomic"
	"testing"
	"time"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

func upcomingBookings(t *testing.T, srv *httptest.Server) []booking {
	t.Helper()
	var got []booking
	request(t, http.MethodGet, srv.URL+"/api/upcoming-bookings", http.StatusOK, &got)
	return got
}

// The later booking is made first, so the list must sort by start, not by creation
func TestUpcomingBookingsOfEveryTypeComeInOneListByStartWithTheTypeAndTheGuest(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	createType(t, srv, "hour", 60)
	post(t, bookingsURL(srv, "hour"),
		`{"start": "`+monday("11:00")+`", "name": "Борис", "email": "boris@example.com", "comment": "Обсудить\nпроект."}`,
		http.StatusCreated, &booking{})
	bookAt(t, srv, "intro-call", monday("10:00"))

	comment := "Обсудить\nпроект."
	want := []booking{
		{Start: monday("10:00"), End: monday("10:30"), EventType: introCall, Name: "Анна", Email: "anna@example.com"},
		{
			Start:     monday("11:00"),
			End:       monday("12:00"),
			EventType: api.EventType{Id: "hour", Title: "Звонок", Description: "Звонок.", DurationMinutes: 60},
			Name:      "Борис",
			Email:     "boris@example.com",
			Comment:   &comment,
		},
	}
	if got := upcomingBookings(t, srv); !reflect.DeepEqual(got, want) {
		t.Fatalf("upcoming bookings %+v, want %+v", got, want)
	}
}

// The end is excluded: the owner sees a booking until it ends, during the call too
func TestABookingIsUpcomingUntilItEnds(t *testing.T) {
	var now atomic.Int64
	now.Store(testNow.Unix())
	srv, _ := startServerWithClock(t, t.TempDir(), "", func() time.Time { return time.Unix(now.Load(), 0) })
	bookAt(t, srv, "intro-call", monday("10:00"))

	booked := booking{Start: monday("10:00"), End: monday("10:30"), EventType: introCall, Name: "Анна", Email: "anna@example.com"}
	for _, tc := range []struct {
		hour, minute, second int
		want                 []booking
	}{
		{10, 0, 0, []booking{booked}},
		{10, 29, 59, []booking{booked}},
		// An empty array, not null
		{10, 30, 0, []booking{}},
	} {
		at := time.Date(2026, 12, 14, tc.hour, tc.minute, tc.second, 0, ownerLocation)
		t.Run(at.Format(time.TimeOnly), func(t *testing.T) {
			now.Store(at.Unix())
			if got := upcomingBookings(t, srv); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("upcoming bookings %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestUpcomingBookingsReturnPhoneOnlyForBookingsWithIt(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	post(t, bookingsURL(srv, "intro-call"),
		`{"start": "`+monday("10:00")+`", "name": "Анна", "email": "anna@example.com", "phone": "  +1 555 123-4567  "}`,
		http.StatusCreated, &booking{})
	bookAt(t, srv, "intro-call", monday("11:00"))

	phone := "+1 555 123-4567"
	want := []booking{
		{Start: monday("10:00"), End: monday("10:30"), EventType: introCall, Name: "Анна", Email: "anna@example.com", Phone: &phone},
		{Start: monday("11:00"), End: monday("11:30"), EventType: introCall, Name: "Анна", Email: "anna@example.com"},
	}
	if got := upcomingBookings(t, srv); !reflect.DeepEqual(got, want) {
		t.Fatalf("upcoming bookings %+v, want %+v", got, want)
	}

	// The booking type reads "phone": null as no phone, so look at the raw fields
	var raw []map[string]json.RawMessage
	request(t, http.MethodGet, srv.URL+"/api/upcoming-bookings", http.StatusOK, &raw)
	if p, ok := raw[1]["phone"]; ok {
		t.Fatalf("phone %s, want no phone field", p)
	}
}

func TestMigrationKeepsOldBookingsWithoutPhoneAndStoresNewOnesWithPhone(t *testing.T) {
	dir := t.TempDir()
	old, err := sql.Open("sqlite", "file:"+filepath.Join(dir, "app.db"))
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"migrations/0001_event_types.sql", "migrations/0002_working_time.sql", "migrations/0003_bookings.sql"} {
		schema, err := migrations.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := old.Exec(string(schema)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := old.Exec("PRAGMA user_version = 3"); err != nil {
		t.Fatal(err)
	}
	if _, err := old.Exec(`INSERT INTO event_types (id, title, description, duration_minutes) VALUES (?, ?, ?, ?)`,
		introCall.Id, introCall.Title, introCall.Description, introCall.DurationMinutes); err != nil {
		t.Fatal(err)
	}
	if _, err := old.Exec(`INSERT INTO working_time (id, days, from_time, to_time) VALUES (1, '["mon","tue","wed","thu","fri"]', '09:00', '18:00')`); err != nil {
		t.Fatal(err)
	}
	if _, err := old.Exec(`INSERT INTO bookings (start_time, end_time, event_type_id, name, email, comment) VALUES
		(?, ?, 'intro-call', 'Старый гость', 'old@example.com', NULL),
		(?, ?, 'intro-call', 'Старый гость', 'old@example.com', 'Обсудить проект.')`,
		testNow.Add(2*time.Hour).Unix(), testNow.Add(150*time.Minute).Unix(),
		testNow.Add(150*time.Minute).Unix(), testNow.Add(3*time.Hour).Unix()); err != nil {
		t.Fatal(err)
	}
	if err := old.Close(); err != nil {
		t.Fatal(err)
	}

	srv, _ := startServer(t, dir)
	post(t, bookingsURL(srv, "intro-call"),
		`{"start": "`+monday("11:00")+`", "name": "Новый гость", "email": "new@example.com", "phone": "+1 555 123-4567"}`,
		http.StatusCreated, &booking{})

	phone, comment := "+1 555 123-4567", "Обсудить проект."
	want := []booking{
		{Start: monday("10:00"), End: monday("10:30"), EventType: introCall, Name: "Старый гость", Email: "old@example.com"},
		{Start: monday("10:30"), End: monday("11:00"), EventType: introCall, Name: "Старый гость", Email: "old@example.com", Comment: &comment},
		{Start: monday("11:00"), End: monday("11:30"), EventType: introCall, Name: "Новый гость", Email: "new@example.com", Phone: &phone},
	}
	if got := upcomingBookings(t, srv); !reflect.DeepEqual(got, want) {
		t.Fatalf("upcoming bookings %+v, want %+v", got, want)
	}
}
