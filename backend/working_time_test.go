package main

import (
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"testing"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

var defaultWorkingTime = api.WorkingTime{
	Days:     []api.Weekday{"mon", "tue", "wed", "thu", "fri"},
	From:     "09:00",
	To:       "18:00",
	TimeZone: "America/New_York",
}

func getWorkingTime(t *testing.T, srv *httptest.Server) api.WorkingTime {
	t.Helper()
	var got api.WorkingTime
	request(t, http.MethodGet, srv.URL+"/api/working-time", http.StatusOK, &got)
	return got
}

func TestEmptyDatabaseHasWorkingTimeMonToFri9To18(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	if got := getWorkingTime(t, srv); !reflect.DeepEqual(got, defaultWorkingTime) {
		t.Fatalf("working time %+v, want %+v", got, defaultWorkingTime)
	}
}

func TestSavedWorkingTimeSurvivesARestart(t *testing.T) {
	dir := t.TempDir()
	first, firstDB := startServer(t, dir)
	want := api.WorkingTime{Days: []api.Weekday{"mon", "sun"}, From: "03:00", To: "24:00", TimeZone: "America/New_York"}

	var saved api.WorkingTime
	sendJSON(t, http.MethodPut, first.URL+"/api/working-time", `{"days": ["sun", "mon", "mon"], "from": "03:00", "to": "24:00"}`,
		http.StatusOK, &saved)
	first.Close()
	_ = firstDB.Close()

	if !reflect.DeepEqual(saved, want) {
		t.Fatalf("saved %+v, want the days as a set in week order: %+v", saved, want)
	}
	srv, _ := startServer(t, dir)
	if got := getWorkingTime(t, srv); !reflect.DeepEqual(got, want) {
		t.Fatalf("working time after restart %+v, want %+v", got, want)
	}
}

func TestInvalidWorkingHoursAreAFieldErrorAndChangeNothing(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	var got api.ApiError
	// from is before 03:00, so to is not compared with it
	sendJSON(t, http.MethodPut, srv.URL+"/api/working-time", `{"days": ["mon"], "from": "02:00", "to": "01:00"}`,
		http.StatusUnprocessableEntity, &got)

	want := map[string]string{"from": "Время от 03:00 до 23:30 с шагом 30 минут"}
	if got.Code != "validation_failed" || got.Fields == nil || !maps.Equal(*got.Fields, want) {
		t.Fatalf("got %+v, want validation_failed with fields %v", got, want)
	}
	if got := getWorkingTime(t, srv); !reflect.DeepEqual(got, defaultWorkingTime) {
		t.Fatalf("working time %+v, want the default %+v", got, defaultWorkingTime)
	}
}

func TestWorkingTimeBodyOfTheWrongShapeIsBadRequest(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for name, body := range map[string]string{
		"not JSON":       `days=mon`,
		"days as string": `{"days": "mon", "from": "09:00", "to": "18:00"}`,
		"from as number": `{"days": ["mon"], "from": 9, "to": "18:00"}`,
		// The decoder takes any string as a weekday; the server must refuse it, before the field errors
		"unknown day":                   `{"days": ["mon", "funday"], "from": "09:00", "to": "18:00"}`,
		"unknown day and a field error": `{"days": ["Mon"], "from": "02:00", "to": "18:00"}`,
	} {
		t.Run(name, func(t *testing.T) {
			var got api.ApiError
			sendJSON(t, http.MethodPut, srv.URL+"/api/working-time", body, http.StatusBadRequest, &got)
			if got.Code != "bad_request" {
				t.Fatalf("code %q, want bad_request", got.Code)
			}
		})
	}
	if got := getWorkingTime(t, srv); !reflect.DeepEqual(got, defaultWorkingTime) {
		t.Fatalf("working time %+v, want the default %+v", got, defaultWorkingTime)
	}
}

func TestSlotsFollowTheChangedWorkingTime(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	sendJSON(t, http.MethodPut, srv.URL+"/api/working-time", `{"days": ["sat"], "from": "10:00", "to": "11:00"}`,
		http.StatusOK, &api.WorkingTime{})

	days := listSlots(t, srv, "intro-call")
	for date, want := range map[string][]string{
		"2026-12-14": {}, // Monday, a working day no more
		"2026-12-19": {"2026-12-19T10:00:00-05:00 2026-12-19T10:30:00-05:00", "2026-12-19T10:30:00-05:00 2026-12-19T11:00:00-05:00"},
		"2026-12-26": {"2026-12-26T10:00:00-05:00 2026-12-26T10:30:00-05:00", "2026-12-26T10:30:00-05:00 2026-12-26T11:00:00-05:00"},
	} {
		if got := days[date]; !slices.Equal(got, want) {
			t.Errorf("slots of %s: %q, want %q", date, got, want)
		}
	}
}
