package main

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

var (
	monToFri = []api.Weekday{"mon", "tue", "wed", "thu", "fri"}
	everyDay = []api.Weekday{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
)

func instant(t *testing.T, rfc3339 string) time.Time {
	t.Helper()
	v, err := time.Parse(time.RFC3339, rfc3339)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func minutes(n int32) api.EventType {
	return api.EventType{Id: "call", Title: "Звонок", Description: "Звонок.", DurationMinutes: n}
}

// slotTexts renders a day's slots as they go out in JSON: "start end", busy ones marked
func slotTexts(d api.Day) []string {
	texts := []string{}
	for _, s := range d.Slots {
		text := s.Start.Format(time.RFC3339) + " " + s.End.Format(time.RFC3339)
		if !s.Free {
			text += " busy"
		}
		texts = append(texts, text)
	}
	return texts
}

func TestBookingWindow(t *testing.T) {
	for _, tc := range []struct {
		name      string
		working   api.WorkingTime
		eventType api.EventType
		bookings  []interval
		now       string
		today     string              // the first of the 14 dates of the window
		want      map[string][]string // the slots of these dates, in order
		allEmpty  bool                // no day of the window has slots
	}{
		{
			name:      "the window starts today and ends on the 14th day",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "10:00"},
			eventType: minutes(30),
			now:       "2026-12-08T08:00:00-05:00", // Tuesday
			today:     "2026-12-08",
			want: map[string][]string{
				"2026-12-08": {"2026-12-08T09:00:00-05:00 2026-12-08T09:30:00-05:00", "2026-12-08T09:30:00-05:00 2026-12-08T10:00:00-05:00"},
				"2026-12-21": {"2026-12-21T09:00:00-05:00 2026-12-21T09:30:00-05:00", "2026-12-21T09:30:00-05:00 2026-12-21T10:00:00-05:00"},
			},
		},
		{
			name:      "the window runs on into the next month and year",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "09:30"},
			eventType: minutes(30),
			now:       "2026-12-25T08:00:00-05:00", // Friday
			today:     "2026-12-25",
			want: map[string][]string{
				"2026-12-31": {"2026-12-31T09:00:00-05:00 2026-12-31T09:30:00-05:00"},
				"2027-01-01": {"2027-01-01T09:00:00-05:00 2027-01-01T09:30:00-05:00"},
				"2027-01-07": {"2027-01-07T09:00:00-05:00 2027-01-07T09:30:00-05:00"},
			},
		},
		{
			name:      "slots starting at or before now are hidden",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "11:00"},
			eventType: minutes(30),
			now:       "2026-12-14T10:00:00-05:00", // Monday
			today:     "2026-12-14",
			want: map[string][]string{
				"2026-12-14": {"2026-12-14T10:30:00-05:00 2026-12-14T11:00:00-05:00"},
				"2026-12-15": {
					"2026-12-15T09:00:00-05:00 2026-12-15T09:30:00-05:00",
					"2026-12-15T09:30:00-05:00 2026-12-15T10:00:00-05:00",
					"2026-12-15T10:00:00-05:00 2026-12-15T10:30:00-05:00",
					"2026-12-15T10:30:00-05:00 2026-12-15T11:00:00-05:00",
				},
			},
		},
		{
			name:      "starts step by 30 minutes and the last slot ends exactly at the end of the working hours",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "12:00"},
			eventType: minutes(60),
			now:       "2026-12-14T08:00:00-05:00",
			today:     "2026-12-14",
			want: map[string][]string{"2026-12-14": {
				"2026-12-14T09:00:00-05:00 2026-12-14T10:00:00-05:00",
				"2026-12-14T09:30:00-05:00 2026-12-14T10:30:00-05:00",
				"2026-12-14T10:00:00-05:00 2026-12-14T11:00:00-05:00",
				"2026-12-14T10:30:00-05:00 2026-12-14T11:30:00-05:00",
				"2026-12-14T11:00:00-05:00 2026-12-14T12:00:00-05:00",
			}},
		},
		{
			name:      "a type longer than the rest of today has no slots today",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "12:00"},
			eventType: minutes(60),
			now:       "2026-12-14T11:15:00-05:00",
			today:     "2026-12-14",
			want: map[string][]string{
				"2026-12-14": {},
				"2026-12-15": {
					"2026-12-15T09:00:00-05:00 2026-12-15T10:00:00-05:00",
					"2026-12-15T09:30:00-05:00 2026-12-15T10:30:00-05:00",
					"2026-12-15T10:00:00-05:00 2026-12-15T11:00:00-05:00",
					"2026-12-15T10:30:00-05:00 2026-12-15T11:30:00-05:00",
					"2026-12-15T11:00:00-05:00 2026-12-15T12:00:00-05:00",
				},
			},
		},
		{
			name:      "a type longer than the working hours has no slots on any day",
			working:   api.WorkingTime{Days: everyDay, From: "09:00", To: "18:00"},
			eventType: minutes(570),
			now:       "2026-12-14T08:00:00-05:00",
			today:     "2026-12-14",
			allEmpty:  true,
		},
		{
			name:      "a day off has no slots",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "09:30"},
			eventType: minutes(30),
			now:       "2026-12-14T08:00:00-05:00",
			today:     "2026-12-14",
			want: map[string][]string{
				"2026-12-18": {"2026-12-18T09:00:00-05:00 2026-12-18T09:30:00-05:00"}, // Friday
				"2026-12-19": {},
				"2026-12-20": {},
				"2026-12-21": {"2026-12-21T09:00:00-05:00 2026-12-21T09:30:00-05:00"}, // Monday
			},
		},
		{
			name:      "a booking of another type makes every slot over it busy",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "12:00"},
			eventType: minutes(60),
			bookings:  []interval{{instant(t, "2026-12-14T10:00:00-05:00"), instant(t, "2026-12-14T10:30:00-05:00")}},
			now:       "2026-12-14T08:00:00-05:00",
			today:     "2026-12-14",
			want: map[string][]string{"2026-12-14": {
				"2026-12-14T09:00:00-05:00 2026-12-14T10:00:00-05:00",
				"2026-12-14T09:30:00-05:00 2026-12-14T10:30:00-05:00 busy",
				"2026-12-14T10:00:00-05:00 2026-12-14T11:00:00-05:00 busy",
				"2026-12-14T10:30:00-05:00 2026-12-14T11:30:00-05:00",
				"2026-12-14T11:00:00-05:00 2026-12-14T12:00:00-05:00",
			}},
		},
		{
			name:      "a slot that only touches a booking stays free",
			working:   api.WorkingTime{Days: monToFri, From: "09:30", To: "11:30"},
			eventType: minutes(30),
			// Given in UTC: 10:00–11:00 in New York
			bookings: []interval{{instant(t, "2026-12-14T15:00:00Z"), instant(t, "2026-12-14T16:00:00Z")}},
			now:      "2026-12-14T08:00:00-05:00",
			today:    "2026-12-14",
			want: map[string][]string{"2026-12-14": {
				"2026-12-14T09:30:00-05:00 2026-12-14T10:00:00-05:00",
				"2026-12-14T10:00:00-05:00 2026-12-14T10:30:00-05:00 busy",
				"2026-12-14T10:30:00-05:00 2026-12-14T11:00:00-05:00 busy",
				"2026-12-14T11:00:00-05:00 2026-12-14T11:30:00-05:00",
			}},
		},
		{
			name:      "a type of 1260 minutes fills the longest working hours, up to the end of the day",
			working:   api.WorkingTime{Days: everyDay, From: "03:00", To: "24:00"},
			eventType: minutes(1260),
			now:       "2026-12-14T02:00:00-05:00",
			today:     "2026-12-14",
			want: map[string][]string{
				"2026-12-14": {"2026-12-14T03:00:00-05:00 2026-12-15T00:00:00-05:00"},
				"2026-12-27": {"2026-12-27T03:00:00-05:00 2026-12-28T00:00:00-05:00"},
			},
		},
		{
			// 14 March 2027: 02:00 EST is followed by 03:00 EDT
			name:      "the day the clocks go forward keeps its wall-clock slots",
			working:   api.WorkingTime{Days: everyDay, From: "03:00", To: "24:00"},
			eventType: minutes(1260),
			now:       "2027-03-13T23:30:00-05:00",
			today:     "2027-03-13",
			want: map[string][]string{
				"2027-03-13": {},
				"2027-03-14": {"2027-03-14T03:00:00-04:00 2027-03-15T00:00:00-04:00"},
				"2027-03-15": {"2027-03-15T03:00:00-04:00 2027-03-16T00:00:00-04:00"},
			},
		},
		{
			// 7 November 2027: the hour from 01:00 to 02:00 comes twice, first EDT, then EST
			name:      "the day the clocks go back keeps its wall-clock slots",
			working:   api.WorkingTime{Days: everyDay, From: "03:00", To: "04:00"},
			eventType: minutes(30),
			now:       "2027-11-06T02:00:00-04:00",
			today:     "2027-11-06",
			want: map[string][]string{
				"2027-11-06": {"2027-11-06T03:00:00-04:00 2027-11-06T03:30:00-04:00", "2027-11-06T03:30:00-04:00 2027-11-06T04:00:00-04:00"},
				"2027-11-07": {"2027-11-07T03:00:00-05:00 2027-11-07T03:30:00-05:00", "2027-11-07T03:30:00-05:00 2027-11-07T04:00:00-05:00"},
			},
		},
		{
			name:      "today is the owner's date, whatever zone now comes in",
			working:   api.WorkingTime{Days: monToFri, From: "09:00", To: "09:30"},
			eventType: minutes(30),
			now:       "2026-12-15T03:00:00Z", // Monday 22:00 in New York
			today:     "2026-12-14",
			want: map[string][]string{
				"2026-12-14": {},
				"2026-12-15": {"2026-12-15T09:00:00-05:00 2026-12-15T09:30:00-05:00"},
			},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			days := bookingWindow(tc.working, tc.eventType, tc.bookings, instant(t, tc.now))

			if len(days) != 14 {
				t.Fatalf("%d days, want 14", len(days))
			}
			date, err := time.Parse(time.DateOnly, tc.today)
			if err != nil {
				t.Fatal(err)
			}
			for _, d := range days {
				// Stepping in UTC, which has no clock changes
				if got, want := d.Date.Format(time.DateOnly), date.Format(time.DateOnly); got != want {
					t.Fatalf("date %s, want %s: the window is 14 days in a row from %s", got, want, tc.today)
				}
				date = date.AddDate(0, 0, 1)
				// A nil list goes out as null, not []
				if d.Slots == nil {
					t.Fatalf("%s: slots are nil, want an empty list", d.Date)
				}
				want, listed := tc.want[d.Date.Format(time.DateOnly)]
				if tc.allEmpty {
					want, listed = []string{}, true
				}
				if got := slotTexts(d); listed && !slices.Equal(got, want) {
					t.Errorf("%s: slots\n%q\nwant\n%q", d.Date, got, want)
				}
			}
		})
	}
}

// offersStart decides slot_unavailable when a guest books: only a start of a listed slot, busy or free, is offered
func TestOffersStart(t *testing.T) {
	working := api.WorkingTime{Days: monToFri, From: "09:00", To: "12:00"}
	now := instant(t, "2026-12-14T10:00:00-05:00") // Monday; the window runs to Sunday 27 December

	for _, tc := range []struct {
		name, start string
		want        bool
	}{
		{"a listed start", "2026-12-14T10:30:00-05:00", true},
		{"the same instant in UTC", "2026-12-14T15:30:00Z", true},
		{"the last start on the last working day of the window", "2026-12-25T11:00:00-05:00", true},
		{"a start that is now", "2026-12-14T10:00:00-05:00", false},
		{"a start off the 30-minute step", "2026-12-14T10:45:00-05:00", false},
		{"a start with seconds", "2026-12-14T10:30:01-05:00", false},
		{"a slot that would end after the working hours", "2026-12-14T11:30:00-05:00", false},
		{"a start before the working hours", "2026-12-15T08:30:00-05:00", false},
		{"a day off", "2026-12-19T09:00:00-05:00", false},
		{"a day after the window", "2026-12-28T09:00:00-05:00", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := offersStart(working, minutes(60), now, instant(t, tc.start)); got != tc.want {
				t.Fatalf("offersStart(%s) = %v, want %v", tc.start, got, tc.want)
			}
		})
	}
}

// day is a day of the window as it comes over HTTP, times kept as the server wrote them
type day struct {
	Date  string
	Slots []struct {
		Start, End string
		Free       bool
	}
}

func listSlots(t *testing.T, srv *httptest.Server, eventTypeID string) map[string][]string {
	t.Helper()
	var days []day
	request(t, http.MethodGet, srv.URL+"/api/event-types/"+eventTypeID+"/slots", http.StatusOK, &days)
	if len(days) != 14 {
		t.Fatalf("%d days, want 14", len(days))
	}
	byDate := map[string][]string{}
	for _, d := range days {
		if d.Slots == nil {
			t.Fatalf("%s: slots are null, want a list", d.Date)
		}
		texts := []string{}
		for _, s := range d.Slots {
			text := s.Start + " " + s.End
			if !s.Free {
				text += " busy"
			}
			texts = append(texts, text)
		}
		byDate[d.Date] = texts
	}
	return byDate
}

// The server's now in the API tests is Monday 14 December 2026, 08:00 in New York
func TestSlotsOfATypeFollowItsDurationAndTheWorkingTime(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	post(t, srv.URL+"/api/event-types",
		`{"id": "deep-dive", "title": "Разбор задачи", "description": "Подробно.", "durationMinutes": 240}`,
		http.StatusCreated, &api.EventType{})

	days := listSlots(t, srv, "deep-dive")

	first, last := "2026-12-14", "2026-12-27"
	if _, ok := days[first]; !ok {
		t.Fatalf("no %s in the window", first)
	}
	if _, ok := days[last]; !ok {
		t.Fatalf("no %s in the window", last)
	}
	// Mon–Fri 09:00–18:00 by default: a 4-hour type starts from 09:00 to 14:00
	want := []string{
		"2026-12-14T09:00:00-05:00 2026-12-14T13:00:00-05:00",
		"2026-12-14T09:30:00-05:00 2026-12-14T13:30:00-05:00",
		"2026-12-14T10:00:00-05:00 2026-12-14T14:00:00-05:00",
		"2026-12-14T10:30:00-05:00 2026-12-14T14:30:00-05:00",
		"2026-12-14T11:00:00-05:00 2026-12-14T15:00:00-05:00",
		"2026-12-14T11:30:00-05:00 2026-12-14T15:30:00-05:00",
		"2026-12-14T12:00:00-05:00 2026-12-14T16:00:00-05:00",
		"2026-12-14T12:30:00-05:00 2026-12-14T16:30:00-05:00",
		"2026-12-14T13:00:00-05:00 2026-12-14T17:00:00-05:00",
		"2026-12-14T13:30:00-05:00 2026-12-14T17:30:00-05:00",
		"2026-12-14T14:00:00-05:00 2026-12-14T18:00:00-05:00",
	}
	if got := days[first]; !slices.Equal(got, want) {
		t.Fatalf("slots of %s:\n%q\nwant\n%q", first, got, want)
	}
	if got := days["2026-12-19"]; len(got) != 0 {
		t.Fatalf("slots of Saturday: %q, want none", got)
	}
}

func TestUnknownEventTypeIsNotFound(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for _, id := range []string{"no-such-type", "Intro-Call", "%20"} {
		for _, path := range []string{"/api/event-types/" + id, "/api/event-types/" + id + "/slots"} {
			t.Run(path, func(t *testing.T) {
				var got api.ApiError
				request(t, http.MethodGet, srv.URL+path, http.StatusNotFound, &got)
				if got.Code != "not_found" {
					t.Fatalf("code %q, want not_found", got.Code)
				}
			})
		}
	}
}

func TestEventTypeIsReadByItsID(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	var got api.EventType
	request(t, http.MethodGet, srv.URL+"/api/event-types/intro-call", http.StatusOK, &got)

	if got != introCall {
		t.Fatalf("event type %+v, want %+v", got, introCall)
	}
}
