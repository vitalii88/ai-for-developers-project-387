package main

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

// Without staticDir (go run, tests) only the API is served; now is a parameter so tests can fix the clock
func newHandler(db *sql.DB, staticDir string, now func() time.Time) http.Handler {
	mux := http.NewServeMux()
	strict := api.NewStrictHandlerWithOptions(server{db, now}, nil, api.StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  badRequest,
		ResponseErrorHandlerFunc: internalError,
	})
	api.HandlerWithOptions(strict, api.StdHTTPServerOptions{BaseRouter: mux, ErrorHandlerFunc: badRequest})
	// The generated "METHOD /api/..." patterns are more specific, so this gets only unknown paths and methods
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, notFound)
	})
	if info, err := os.Stat(staticDir); err == nil && info.IsDir() {
		// A nested mux, because "GET /" next to "/api/" is a pattern conflict; it answers 405 to other methods
		static := http.NewServeMux()
		static.Handle("GET /", frontend(os.DirFS(staticDir)))
		mux.Handle("/", static)
	}
	return mux
}

// frontend serves the requested file, or index.html for any other path: pages are client-side routes (ADR-0001)
func frontend(files fs.FS) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		if info, err := fs.Stat(files, name); err != nil || info.IsDir() || name == "index.html" {
			name = "index.html"
			// ServeFileFS redirects a URL path ending in /index.html to ./ instead of serving the file
			r = r.Clone(r.Context())
			r.URL.Path = "/"
		}
		http.ServeFileFS(w, r, files, name)
	}
}

func badRequest(w http.ResponseWriter, _ *http.Request, _ error) {
	writeError(w, http.StatusBadRequest, malformed)
}

func internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
	writeError(w, http.StatusInternalServerError, api.ApiError{Code: "internal_error", Message: "Внутренняя ошибка сервера"})
}

func writeError(w http.ResponseWriter, status int, body api.ApiError) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func main() {
	db, err := openDB("data")
	if err != nil {
		log.Fatal(err)
	}
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	// Next to the binary, as in the Docker image; go run and the browser test build elsewhere, so they serve only the API
	staticDir := filepath.Join(filepath.Dir(exe), "static")
	addr := ":" + cmp.Or(os.Getenv("PORT"), "8080")
	log.Println("backend listening on", addr)
	log.Fatal(http.ListenAndServe(addr, newHandler(db, staticDir, time.Now)))
}
