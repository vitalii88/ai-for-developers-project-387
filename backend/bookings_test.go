package main

import (
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

// booking is a booking as it comes over HTTP, times kept as the server wrote them
type booking struct {
	Start, End  string
	EventType   api.EventType
	Name, Email string
	Phone       *string
	Comment     *string
}

func bookingsURL(srv *httptest.Server, eventTypeID string) string {
	return srv.URL + "/api/event-types/" + eventTypeID + "/bookings"
}

// The server's now in the API tests is Monday 14 December 2026, 08:00 in New York
func TestBookingIsCreatedWithTheTrimmedGuestDataInTheOwnersTimeZone(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	var got booking
	// 15:00Z is 10:00 in New York
	post(t, bookingsURL(srv, "intro-call"),
		`{"start": "2026-12-14T15:00:00Z", "name": "  Анна ", "email": " Anna.Smith@Example.com ", "comment": "\n Обсудить\nпроект.  "}`,
		http.StatusCreated, &got)

	comment := "Обсудить\nпроект."
	want := booking{
		Start:     "2026-12-14T10:00:00-05:00",
		End:       "2026-12-14T10:30:00-05:00",
		EventType: introCall,
		Name:      "Анна",
		Email:     "Anna.Smith@Example.com",
		Comment:   &comment,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("booking %+v, want %+v", got, want)
	}
}

// bookAt books start for a guest on the type and expects it to be created
func bookAt(t *testing.T, srv *httptest.Server, eventTypeID, start string) {
	t.Helper()
	post(t, bookingsURL(srv, eventTypeID), `{"start": "`+start+`", "name": "Анна", "email": "anna@example.com"}`,
		http.StatusCreated, &booking{})
}

// createType creates an event type of so many minutes through the API
func createType(t *testing.T, srv *httptest.Server, id string, minutes int) {
	t.Helper()
	post(t, srv.URL+"/api/event-types",
		fmt.Sprintf(`{"id": %q, "title": "Звонок", "description": "Звонок.", "durationMinutes": %d}`, id, minutes),
		http.StatusCreated, &api.EventType{})
}

func TestBookedTimeMakesTheSlotsOverItBusyForEveryType(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	createType(t, srv, "hour", 60)

	bookAt(t, srv, "intro-call", "2026-12-14T10:00:00-05:00")

	monday := "2026-12-14"
	if got := listSlots(t, srv, "intro-call")[monday][1:4]; !slices.Equal(got, []string{
		"2026-12-14T09:30:00-05:00 2026-12-14T10:00:00-05:00",
		"2026-12-14T10:00:00-05:00 2026-12-14T10:30:00-05:00 busy",
		"2026-12-14T10:30:00-05:00 2026-12-14T11:00:00-05:00",
	}) {
		t.Fatalf("intro-call slots around the booking: %q", got)
	}
	if got := listSlots(t, srv, "hour")[monday][:4]; !slices.Equal(got, []string{
		"2026-12-14T09:00:00-05:00 2026-12-14T10:00:00-05:00",
		"2026-12-14T09:30:00-05:00 2026-12-14T10:30:00-05:00 busy",
		"2026-12-14T10:00:00-05:00 2026-12-14T11:00:00-05:00 busy",
		"2026-12-14T10:30:00-05:00 2026-12-14T11:30:00-05:00",
	}) {
		t.Fatalf("slots of another type around the booking: %q", got)
	}
}

// postError expects an error answer with this status and returns it
func postError(t *testing.T, url, body string, wantStatus int) api.ApiError {
	t.Helper()
	var got api.ApiError
	post(t, url, body, wantStatus, &got)
	return got
}

func TestBookingAnUnknownTypeIsNotFoundBeforeTheFieldsAreChecked(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	got := postError(t, bookingsURL(srv, "no-such-type"), `{"start": "2026-12-14T10:00:00-05:00", "name": "", "email": "anna"}`,
		http.StatusNotFound)

	if got.Code != "not_found" {
		t.Fatalf("code %q, want not_found", got.Code)
	}
}

// Fields come second in the order of checks, after the type and before the slot and the overlap
func TestGuestFieldErrorsComeAllAtOnceBeforeTheSlotIsChecked(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	bookAt(t, srv, "intro-call", "2026-12-14T10:00:00-05:00")

	for name, start := range map[string]string{
		"on a busy slot":                "2026-12-14T10:00:00-05:00",
		"at a start that gives no slot": "2026-12-14T10:15:00-05:00",
	} {
		t.Run(name, func(t *testing.T) {
			got := postError(t, bookingsURL(srv, "intro-call"),
				`{"start": "`+start+`", "name": " ", "email": "anna@localhost"}`, http.StatusUnprocessableEntity)

			want := map[string]string{"name": "Введите имя, до 100 символов", "email": "Введите email вида name@example.com"}
			if got.Code != "validation_failed" || got.Fields == nil || !maps.Equal(*got.Fields, want) {
				t.Fatalf("got %+v, want validation_failed with fields %v", got, want)
			}
		})
	}
}

func TestStartThatGivesNoSlotIsSlotUnavailable(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	// From 03:00, so that before now (08:00) there are working hours whose slots have passed
	sendJSON(t, http.MethodPut, srv.URL+"/api/working-time", `{"days": ["mon", "tue", "wed", "thu", "fri"], "from": "03:00", "to": "18:00"}`,
		http.StatusOK, &api.WorkingTime{})
	createType(t, srv, "hour", 60)

	for name, start := range map[string]string{
		"a slot that has passed":               `"start": "2026-12-14T07:30:00-05:00",`,
		"a slot that starts now":               `"start": "2026-12-14T08:00:00-05:00",`,
		"a start off the 30-minute step":       `"start": "2026-12-14T10:15:00-05:00",`,
		"a start with seconds":                 `"start": "2026-12-14T10:00:30-05:00",`,
		"a start before the working hours":     `"start": "2026-12-15T02:30:00-05:00",`,
		"a slot that ends after working hours": `"start": "2026-12-14T17:30:00-05:00",`,
		"a day off":                            `"start": "2026-12-19T10:00:00-05:00",`,
		"a day after the window":               `"start": "2026-12-28T10:00:00-05:00",`,
		"no start":                             ``,
	} {
		t.Run(name, func(t *testing.T) {
			got := postError(t, bookingsURL(srv, "hour"), `{`+start+` "name": "Анна", "email": "anna@example.com"}`,
				http.StatusUnprocessableEntity)
			if got.Code != "slot_unavailable" {
				t.Fatalf("code %q, want slot_unavailable", got.Code)
			}
		})
	}

	// The first slot after now, so the starts above fail for their own reasons
	bookAt(t, srv, "hour", "2026-12-14T08:30:00-05:00")
}

func TestBookingBodyOfTheWrongShapeIsBadRequest(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for name, body := range map[string]string{
		"not JSON":                  `start=2026-12-14T10:00:00-05:00`,
		"a start with a space":      `{"start": "2026-12-14 10:00:00-05:00", "name": "Анна", "email": "anna@example.com"}`,
		"a start without an offset": `{"start": "2026-12-14T10:00:00", "name": "Анна", "email": "anna@example.com"}`,
		"an empty start":            `{"start": "", "name": "Анна", "email": "anna@example.com"}`,
		"a name as a number":        `{"start": "2026-12-14T10:00:00-05:00", "name": 42, "email": "anna@example.com"}`,
	} {
		t.Run(name, func(t *testing.T) {
			if got := postError(t, bookingsURL(srv, "intro-call"), body, http.StatusBadRequest); got.Code != "bad_request" {
				t.Fatalf("code %q, want bad_request", got.Code)
			}
		})
	}
}

func TestBookingWithoutACommentHasNoCommentField(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for start, comment := range map[string]string{
		"2026-12-14T10:00:00-05:00": `"comment": "",`,
		"2026-12-14T11:00:00-05:00": `"comment": " \n ",`,
		"2026-12-14T12:00:00-05:00": ``,
	} {
		t.Run(comment, func(t *testing.T) {
			var got map[string]json.RawMessage
			post(t, bookingsURL(srv, "intro-call"),
				`{"start": "`+start+`", `+comment+` "name": "Анна", "email": "anna@example.com"}`,
				http.StatusCreated, &got)
			if c, ok := got["comment"]; ok {
				t.Fatalf("comment %s, want no comment field", c)
			}
		})
	}
}

func TestBookingWithPhoneReturnsTheTrimmedPhoneForEveryEventType(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	createType(t, srv, "hour", 60)

	for _, tc := range []struct {
		eventTypeID, start string
		want               string
	}{
		{"intro-call", "2026-12-14T10:00:00-05:00", "+1 555 123-4567"},
		{"hour", "2026-12-14T11:00:00-05:00", "8 (999) 123-45-67"},
	} {
		t.Run(tc.eventTypeID, func(t *testing.T) {
			var got booking
			post(t, bookingsURL(srv, tc.eventTypeID),
				`{"start": "`+tc.start+`", "name": "Анна", "email": "anna@example.com", "phone": "  `+tc.want+`  "}`,
				http.StatusCreated, &got)
			if got.Phone == nil || *got.Phone != tc.want {
				t.Fatalf("phone %v, want %q", got.Phone, tc.want)
			}
		})
	}
}

func TestBookingWithBadPhoneIsAFieldErrorBeforeTheSlotAndConflictChecks(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	bookAt(t, srv, "intro-call", "2026-12-14T10:00:00-05:00")

	for name, start := range map[string]string{
		"on a busy slot":                "2026-12-14T10:00:00-05:00",
		"at a start that gives no slot": "2026-12-14T10:15:00-05:00",
	} {
		t.Run(name, func(t *testing.T) {
			got := postError(t, bookingsURL(srv, "intro-call"),
				`{"start": "`+start+`", "name": " ", "email": "anna@localhost", "phone": "12-34"}`, http.StatusUnprocessableEntity)

			want := map[string]string{
				"name":  "Введите имя, до 100 символов",
				"email": "Введите email вида name@example.com",
				"phone": "Введите телефон, например +1 555 123-4567",
			}
			if got.Code != "validation_failed" || got.Fields == nil || !maps.Equal(*got.Fields, want) {
				t.Fatalf("got %+v, want validation_failed with fields %v", got, want)
			}
		})
	}
}

func TestBookingWithAValidPhoneOnABusySlotIsAConflictWithoutASecondBooking(t *testing.T) {
	srv, db := startServer(t, t.TempDir())
	bookAt(t, srv, "intro-call", "2026-12-14T10:00:00-05:00")

	got := postError(t, bookingsURL(srv, "intro-call"),
		`{"start": "2026-12-14T10:00:00-05:00", "name": "Анна", "email": "anna@example.com", "phone": "+1 555 123-4567"}`,
		http.StatusConflict)
	if got.Code != "conflict" {
		t.Fatalf("code %q, want conflict", got.Code)
	}
	var rows int
	if err := db.QueryRow("SELECT COUNT(*) FROM bookings").Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 1 {
		t.Fatalf("%d bookings in the database, want 1", rows)
	}
}

func TestBookingWithoutAPhoneHasNoPhoneField(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for start, phone := range map[string]string{
		"2026-12-14T10:00:00-05:00": `"phone": "",`,
		"2026-12-14T11:00:00-05:00": `"phone": "   ",`,
		"2026-12-14T12:00:00-05:00": ``,
	} {
		t.Run(phone, func(t *testing.T) {
			var got map[string]json.RawMessage
			post(t, bookingsURL(srv, "intro-call"),
				`{"start": "`+start+`", `+phone+` "name": "Анна", "email": "anna@example.com"}`,
				http.StatusCreated, &got)
			if p, ok := got["phone"]; ok {
				t.Fatalf("phone %s, want no phone field", p)
			}
		})
	}
}

// attempt is a booking a test tries to make: the type and the start as HH:MM on Monday 14 December
type attempt struct{ eventTypeID, start string }

func monday(hhmm string) string { return "2026-12-14T" + hhmm + ":00-05:00" }

// tryBooking sends a booking of a guest and returns the status and the body, whatever they are; safe in goroutines
func tryBooking(srv *httptest.Server, eventTypeID, start string) (int, string, error) {
	resp, err := http.Post(bookingsURL(srv, eventTypeID), "application/json",
		strings.NewReader(`{"start": "`+start+`", "name": "Анна", "email": "anna@example.com"}`))
	if err != nil {
		return 0, "", err
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	return resp.StatusCode, string(body), err
}

// The second order catches a check that only asks whether the new start falls inside an existing booking
func TestOverlappingBookingIsAConflictAndTouchingIsNot(t *testing.T) {
	for _, tc := range []struct {
		name          string
		first, second attempt
		wantStatus    int
	}{
		{"60 min at 10:00, then 30 min at 10:30", attempt{"hour", "10:00"}, attempt{"intro-call", "10:30"}, http.StatusConflict},
		{"30 min at 10:30, then 60 min at 10:00", attempt{"intro-call", "10:30"}, attempt{"hour", "10:00"}, http.StatusConflict},
		{"60 min at 10:00, then another type of 30 min at 10:00", attempt{"hour", "10:00"}, attempt{"intro-call", "10:00"}, http.StatusConflict},
		{"60 min at 10:00, then 30 min at 11:00", attempt{"hour", "10:00"}, attempt{"intro-call", "11:00"}, http.StatusCreated},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv, _ := startServer(t, t.TempDir())
			createType(t, srv, "hour", 60)
			bookAt(t, srv, tc.first.eventTypeID, monday(tc.first.start))

			status, body, err := tryBooking(srv, tc.second.eventTypeID, monday(tc.second.start))
			if err != nil {
				t.Fatal(err)
			}

			var got api.ApiError
			_ = json.Unmarshal([]byte(body), &got)
			if status != tc.wantStatus || status == http.StatusConflict && got.Code != "conflict" {
				t.Fatalf("second booking: %d %s, want %d", status, body, tc.wantStatus)
			}
		})
	}
}

// Requests that come at once still meet the rule: the check and the insert are one transaction
func TestSimultaneousOverlappingBookingsLetExactlyOneThrough(t *testing.T) {
	for _, tc := range []struct {
		name     string
		attempts []attempt
	}{
		{"10 guests book the same slot", slices.Repeat([]attempt{{"intro-call", "10:00"}}, 10)},
		{"60 min at 10:00 and 30 min at 10:30", []attempt{{"hour", "10:00"}, {"intro-call", "10:30"}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv, db := startServer(t, t.TempDir())
			createType(t, srv, "hour", 60)

			type answer struct {
				status int
				body   string
				err    error
			}
			answers := make(chan answer, len(tc.attempts))
			signal := make(chan struct{})
			var wg sync.WaitGroup
			for _, a := range tc.attempts {
				wg.Go(func() {
					<-signal
					status, body, err := tryBooking(srv, a.eventTypeID, monday(a.start))
					answers <- answer{status, body, err}
				})
			}
			// Hold the one connection until every request waits for it, so they all reach the database together
			conn, err := db.Conn(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			waits := db.Stats().WaitCount
			close(signal)
			for deadline := time.Now().Add(5 * time.Second); db.Stats().WaitCount < waits+int64(len(tc.attempts)); {
				if time.Now().After(deadline) {
					_ = conn.Close()
					t.Fatalf("%d of %d requests wait for the database", db.Stats().WaitCount-waits, len(tc.attempts))
				}
				time.Sleep(time.Millisecond)
			}
			_ = conn.Close()
			wg.Wait()
			close(answers)

			created := 0
			for a := range answers {
				var got api.ApiError
				_ = json.Unmarshal([]byte(a.body), &got)
				switch {
				case a.err != nil:
					t.Error(a.err)
				case a.status == http.StatusCreated:
					created++
				case a.status != http.StatusConflict || got.Code != "conflict":
					t.Errorf("answer %d %s, want 201 or 409 conflict", a.status, a.body)
				}
			}
			if created != 1 {
				t.Errorf("%d bookings created, want exactly 1", created)
			}
			// Only these requests write bookings, so one row means no two booked intervals overlap
			var rows int
			if err := db.QueryRow("SELECT COUNT(*) FROM bookings").Scan(&rows); err != nil {
				t.Fatal(err)
			}
			if rows != 1 {
				t.Fatalf("%d bookings in the database, want 1", rows)
			}
		})
	}
}
