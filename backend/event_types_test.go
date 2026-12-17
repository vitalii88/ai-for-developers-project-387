package main

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

// post sends body as JSON, checks the status and decodes the JSON answer into out
func post(t *testing.T, url, body string, wantStatus int, out any) {
	t.Helper()
	sendJSON(t, http.MethodPost, url, body, wantStatus, out)
}

// sendJSON sends body as JSON with method, checks the status and decodes the JSON answer into out
func sendJSON(t *testing.T, method, url, body string, wantStatus int, out any) {
	t.Helper()
	req, err := http.NewRequest(method, url, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != wantStatus {
		t.Fatalf("%s %s %s: status %d, want %d", method, url, body, resp.StatusCode, wantStatus)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		t.Fatalf("%s %s: decode body: %v", method, url, err)
	}
}

// postInvalidEventType expects a 422 validation_failed and returns its fields
func postInvalidEventType(t *testing.T, srv *httptest.Server, body string) map[string]string {
	t.Helper()
	var got api.ApiError
	post(t, srv.URL+"/api/event-types", body, http.StatusUnprocessableEntity, &got)
	if got.Code != "validation_failed" || got.Fields == nil {
		t.Fatalf("got %+v, want validation_failed with fields", got)
	}
	return *got.Fields
}

func TestCreatedEventTypeComesAfterTheExistingOnes(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())
	want := api.EventType{Id: "deep-dive", Title: "Разбор задачи", Description: "Подробно разбираем\nвашу задачу.", DurationMinutes: 90}

	var created api.EventType
	post(t, srv.URL+"/api/event-types",
		`{"id": " deep-dive ", "title": "  Разбор задачи ", "description": "\nПодробно разбираем\nвашу задачу. ", "durationMinutes": 90}`,
		http.StatusCreated, &created)

	if created != want {
		t.Fatalf("created %+v, want the trimmed %+v", created, want)
	}
	if got := listEventTypes(t, srv); !slices.Equal(got, []api.EventType{introCall, want}) {
		t.Fatalf("event types: %+v, want intro-call, then the new one", got)
	}
}

func TestRepeatedEventTypeIDIsAFieldError(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	fields := postInvalidEventType(t, srv, `{"id": "intro-call", "title": "Ещё одно знакомство", "description": "Другое.", "durationMinutes": 45}`)

	if want := map[string]string{"id": "Тип с id «intro-call» уже есть"}; !maps.Equal(fields, want) {
		t.Fatalf("fields %v, want %v", fields, want)
	}
	if got := listEventTypes(t, srv); !slices.Equal(got, []api.EventType{introCall}) {
		t.Fatalf("event types: %+v, want only intro-call", got)
	}
}

func TestEventTypeFieldErrorsComeAllAtOnce(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	fields := postInvalidEventType(t, srv, `{"id": "intro-call", "title": "   ", "description": "Другое.", "durationMinutes": 4}`)

	want := map[string]string{
		"id":              "Тип с id «intro-call» уже есть",
		"title":           "Введите название, до 100 символов",
		"durationMinutes": "Целое число минут от 5 до 1260",
	}
	if !maps.Equal(fields, want) {
		t.Fatalf("fields %v, want %v", fields, want)
	}
}

func TestEventTypeBodyOfTheWrongShapeIsBadRequest(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for name, body := range map[string]string{
		"not JSON":            `id=deep-dive`,
		"duration as string":  `{"id": "deep-dive", "title": "Разбор", "description": "Разбор.", "durationMinutes": "90"}`,
		"fractional duration": `{"id": "deep-dive", "title": "Разбор", "description": "Разбор.", "durationMinutes": 30.5}`,
	} {
		t.Run(name, func(t *testing.T) {
			var got api.ApiError
			post(t, srv.URL+"/api/event-types", body, http.StatusBadRequest, &got)
			if got.Code != "bad_request" {
				t.Fatalf("code %q, want bad_request", got.Code)
			}
		})
	}
}
