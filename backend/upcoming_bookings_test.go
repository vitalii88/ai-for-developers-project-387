package main

import (
	"net/http"
	"net/http/httptest"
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
