package main

import (
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

var introCall = api.EventType{
	Id:              "intro-call",
	Title:           "Знакомство",
	Description:     "Короткий звонок, чтобы познакомиться и обсудить вашу задачу.",
	DurationMinutes: 30,
}

// testNow is the server's now in the API tests: Monday 14 December 2026, 08:00 in New York
var testNow = time.Date(2026, 12, 14, 8, 0, 0, 0, ownerLocation)

// startServer serves the handler main serves, on the SQLite database in dataDir, without a frontend
func startServer(t *testing.T, dataDir string) (*httptest.Server, *sql.DB) {
	t.Helper()
	return startServerWithFrontend(t, dataDir, "")
}

// startServerWithFrontend also serves the built frontend from staticDir
func startServerWithFrontend(t *testing.T, dataDir, staticDir string) (*httptest.Server, *sql.DB) {
	t.Helper()
	return startServerWithClock(t, dataDir, staticDir, func() time.Time { return testNow })
}

// startServerWithClock asks now for the server's time on every request, so a test can move it
func startServerWithClock(t *testing.T, dataDir, staticDir string, now func() time.Time) (*httptest.Server, *sql.DB) {
	t.Helper()
	db, err := openDB(dataDir)
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	srv := httptest.NewServer(newHandler(db, staticDir, now))
	t.Cleanup(srv.Close)
	return srv, db
}

// send sends a bodiless request without following redirects and returns the status and the body as text
func send(t *testing.T, method, url string) (int, string) {
	t.Helper()
	req, err := http.NewRequest(method, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultTransport.RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("%s %s: read body: %v", method, url, err)
	}
	return resp.StatusCode, string(body)
}

// request sends a bodiless request, checks the status and decodes the JSON body into out
func request(t *testing.T, method, url string, wantStatus int, out any) {
	t.Helper()
	req, err := http.NewRequest(method, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != wantStatus {
		t.Fatalf("%s %s: status %d, want %d", method, url, resp.StatusCode, wantStatus)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		t.Fatalf("%s %s: decode body: %v", method, url, err)
	}
}

func listEventTypes(t *testing.T, srv *httptest.Server) []api.EventType {
	t.Helper()
	var got []api.EventType
	request(t, http.MethodGet, srv.URL+"/api/event-types", http.StatusOK, &got)
	return got
}

func TestEmptyDatabaseListsIntroCall(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	if got := listEventTypes(t, srv); !slices.Equal(got, []api.EventType{introCall}) {
		t.Fatalf("event types: %+v, want only %+v", got, introCall)
	}
}

func TestRestartKeepsDataAndDoesNotSeedAgain(t *testing.T) {
	dir := t.TempDir()
	first, firstDB := startServer(t, dir)
	first.Close()
	_ = firstDB.Close()

	srv, _ := startServer(t, dir)

	if got := listEventTypes(t, srv); !slices.Equal(got, []api.EventType{introCall}) {
		t.Fatalf("event types after restart: %+v, want only %+v", got, introCall)
	}
}

func TestUnknownAPIRequestIsNotFound(t *testing.T) {
	srv, _ := startServer(t, t.TempDir())

	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/no-such-thing"},
		// The path exists, the method does not
		{http.MethodDelete, "/api/event-types"},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			var got api.ApiError
			request(t, tc.method, srv.URL+tc.path, http.StatusNotFound, &got)
			if got.Code != "not_found" {
				t.Fatalf("code %q, want not_found", got.Code)
			}
		})
	}
}

func TestFrontendIsServedOutsideAPI(t *testing.T) {
	const index, script = `<div id="root"></div>`, "console.log('app')"
	static := t.TempDir()
	for name, content := range map[string]string{"index.html": index, "assets/app.js": script} {
		file := filepath.Join(static, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	srv, _ := startServerWithFrontend(t, t.TempDir(), static)

	for _, tc := range []struct {
		method, path string
		wantStatus   int
		wantBody     string
	}{
		{http.MethodGet, "/assets/app.js", http.StatusOK, script},
		{http.MethodGet, "/", http.StatusOK, index},
		{http.MethodGet, "/index.html", http.StatusOK, index},
		// Pages are routes of the client-side router (ADR-0001), so any other path gets index.html
		{http.MethodGet, "/book", http.StatusOK, index},
		{http.MethodGet, "/book/intro-call", http.StatusOK, index},
		{http.MethodGet, "/assets/missing.js", http.StatusOK, index},
		// A directory is not listed
		{http.MethodGet, "/assets", http.StatusOK, index},
		{http.MethodGet, "/assets/", http.StatusOK, index},
		{http.MethodPost, "/book", http.StatusMethodNotAllowed, ""},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			status, body := send(t, tc.method, srv.URL+tc.path)
			if status != tc.wantStatus || (tc.wantBody != "" && body != tc.wantBody) {
				t.Fatalf("status %d, body %q; want %d, %q", status, body, tc.wantStatus, tc.wantBody)
			}
		})
	}

	t.Run("API paths stay API", func(t *testing.T) {
		if got := listEventTypes(t, srv); !slices.Equal(got, []api.EventType{introCall}) {
			t.Fatalf("event types: %+v, want only %+v", got, introCall)
		}
		var got api.ApiError
		request(t, http.MethodGet, srv.URL+"/api/no-such-thing", http.StatusNotFound, &got)
		if got.Code != "not_found" {
			t.Fatalf("code %q, want not_found", got.Code)
		}
	})
}

func TestWithoutStaticDirOnlyAPIIsServed(t *testing.T) {
	srv, _ := startServerWithFrontend(t, t.TempDir(), filepath.Join(t.TempDir(), "static"))

	if status, _ := send(t, http.MethodGet, srv.URL+"/book"); status != http.StatusNotFound {
		t.Fatalf("GET /book: status %d, want 404", status)
	}
	if got := listEventTypes(t, srv); !slices.Equal(got, []api.EventType{introCall}) {
		t.Fatalf("event types: %+v, want only %+v", got, introCall)
	}
}

func TestStorageFailureIsInternalError(t *testing.T) {
	srv, db := startServer(t, t.TempDir())
	_ = db.Close()

	var got api.ApiError
	request(t, http.MethodGet, srv.URL+"/api/event-types", http.StatusInternalServerError, &got)
	if got.Code != "internal_error" {
		t.Fatalf("code %q, want internal_error", got.Code)
	}
}
