package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestUpdateAndEndpoints(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if err := initDB(db); err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Authorization") != "Bearer secret" {
			t.Fatal("token ausente")
		}
		body := `{"is_playing":true,"item":{"id":"a","name":"Song","duration_ms":181000,"artists":[{"name":"Artist"}],"album":{"name":"Album"},"external_urls":{"spotify":"https://open.spotify.com/track/a"}}}`
		if strings.Contains(r.URL.Path, "recently-played") {
			body = `{"items":[{"played_at":"2026-01-01T00:00:00Z","track":{"id":"a","name":"Song","duration_ms":181000,"artists":[{"name":"Artist"}],"album":{"name":"Album"}}}]}`
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	s := &service{db: db, client: client, token: "secret"}
	s.update(context.Background(), time.Now())
	for _, tc := range []struct {
		path string
		want string
	}{{"/api/spotify/current", "Song"}, {"/api/spotify/recent", "played_at"}} {
		w := httptest.NewRecorder()
		s.handler().ServeHTTP(w, httptest.NewRequest("GET", "http://127.0.0.1:8080"+tc.path, nil))
		if w.Code != 200 || !strings.Contains(w.Body.String(), tc.want) || strings.Contains(w.Body.String(), "secret") {
			t.Fatalf("%s: %d %s", tc.path, w.Code, w.Body.String())
		}
		if !json.Valid(w.Body.Bytes()) || !strings.Contains(w.Body.String(), `"duration_ms":181000`) {
			t.Fatalf("resposta sem duração válida: %s", w.Body.String())
		}
	}
	w := httptest.NewRecorder()
	req := httptest.NewRequest("GET", "http://127.0.0.1:8080/api/spotify/current", nil)
	req.Header.Set("Origin", "https://evil.example")
	s.handler().ServeHTTP(w, req)
	if w.Code != 403 {
		t.Fatal("origem não bloqueada")
	}
}

func TestRequestSecurity(t *testing.T) {
	handler := (&service{}).handler()
	for _, tc := range []struct {
		name string
		host string
		site string
		want int
	}{
		{name: "same origin", host: "127.0.0.1:8888", site: "same-origin", want: http.StatusServiceUnavailable},
		{name: "cross site", host: "127.0.0.1:8888", site: "cross-site", want: http.StatusForbidden},
		{name: "foreign host", host: "example.org:8888", want: http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "http://"+tc.host+"/api/spotify/current", nil)
			req.Header.Set("Sec-Fetch-Site", tc.site)
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != tc.want || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("status = %d, Cache-Control = %q", w.Code, w.Header().Get("Cache-Control"))
			}
		})
	}
}

func TestUnavailableCurrent(t *testing.T) {
	s := &service{}
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, httptest.NewRequest("GET", "http://127.0.0.1:8080/api/spotify/current", nil))
	if w.Code != 503 {
		t.Fatalf("status: %d", w.Code)
	}
}

func TestSpotifyRateLimitAndNoPlayback(t *testing.T) {
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		h := make(http.Header)
		if strings.Contains(r.URL.Path, "recently-played") {
			h.Set("Retry-After", "60")
			body := `{"error":{"reason":"QUOTA_EXCEEDED","message":"upstream detail"}}`
			return &http.Response{StatusCode: 429, Header: h, Body: io.NopCloser(strings.NewReader(body))}, nil
		}
		return &http.Response{StatusCode: 204, Header: h, Body: io.NopCloser(strings.NewReader(""))}, nil
	})}
	s := &service{client: client, token: "test"}
	status, err := s.request(context.Background(), "me/player/currently-playing", &struct{}{})
	if status != 204 || err != nil {
		t.Fatalf("expected 204, got %d, %v", status, err)
	}
	status, err = s.request(context.Background(), "me/player/recently-played?limit=5", &struct{}{})
	if status != 429 || err == nil || !s.retryUntil.After(time.Now()) {
		t.Fatalf("rate limit was not respected")
	}
	if !strings.Contains(err.Error(), "cota do Spotify excedida") || strings.Contains(err.Error(), "upstream detail") {
		t.Fatalf("unexpected quota diagnostic: %v", err)
	}
}

func TestPollingCadenceAndCooldown(t *testing.T) {
	currentCalls, recentCalls := 0, 0
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/v1/me/player/currently-playing" {
			currentCalls++
			return &http.Response{StatusCode: http.StatusInternalServerError, Body: http.NoBody}, nil
		}
		recentCalls++
		if recentCalls == 2 {
			return &http.Response{StatusCode: http.StatusTooManyRequests, Header: http.Header{"Retry-After": {"60"}}, Body: http.NoBody}, nil
		}
		return &http.Response{StatusCode: http.StatusInternalServerError, Body: http.NoBody}, nil
	})}
	s := &service{client: client, token: "test"}
	ctx := context.Background()
	started := time.Now()
	for minute := 0; minute < 10; minute += 2 {
		s.update(ctx, started.Add(time.Duration(minute)*time.Minute))
	}
	if currentCalls != 1 || recentCalls != 1 {
		t.Fatalf("polls before history interval: current=%d recent=%d", currentCalls, recentCalls)
	}
	s.update(ctx, started.Add(10*time.Minute))
	s.update(ctx, started.Add(20*time.Minute))
	if currentCalls != 2 || recentCalls != 2 {
		t.Fatalf("polls during cooldown: current=%d recent=%d", currentCalls, recentCalls)
	}
	s.retryUntil = time.Now().Add(-time.Second)
	s.update(ctx, started.Add(22*time.Minute))
	if currentCalls != 3 || recentCalls != 3 {
		t.Fatalf("polls after cooldown: current=%d recent=%d", currentCalls, recentCalls)
	}
}

func TestCurrentPollingFollowsPlayback(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	db.SetMaxOpenConns(1)
	if err := initDB(db); err != nil {
		t.Fatal(err)
	}
	var minute int
	var currentPolls, recentPolls []int
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/v1/me/player/recently-played" {
			recentPolls = append(recentPolls, minute)
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"items":[]}`))}, nil
		}
		currentPolls = append(currentPolls, minute)
		var body string
		switch minute {
		case 10, 14:
			body = `{"is_playing":true,"item":{"id":"a","name":"Song"}}`
		case 12, 22:
			body = `{"is_playing":false}`
		case 18:
			// An invalid response breaks the streak of confirmed idle checks.
			body = `{}`
		default:
			return &http.Response{StatusCode: http.StatusNoContent, Body: http.NoBody}, nil
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	s := &service{db: db, client: client, token: "test"}
	started := time.Now()
	for minute = 0; minute <= 32; minute += 2 {
		s.update(context.Background(), started.Add(time.Duration(minute)*time.Minute))
		if minute == 12 && s.current != nil {
			t.Fatal("paused song still reported as currently playing")
		}
		if (minute == 0 || minute == 22) && time.Until(s.currentValidUntil) < idlePollInterval {
			t.Fatal("idle response expires before the next scheduled check")
		}
	}
	if want := []int{0, 10, 12, 14, 16, 18, 20, 22, 32}; !slices.Equal(currentPolls, want) {
		t.Fatalf("current polls at minutes %v, want %v", currentPolls, want)
	}
	if want := []int{0, 10, 20, 30}; !slices.Equal(recentPolls, want) {
		t.Fatalf("history polls at minutes %v, want %v", recentPolls, want)
	}
}

func TestRecentDeduplicatesAndPreservesHistory(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	db.SetMaxOpenConns(1)
	if err := initDB(db); err != nil {
		t.Fatal(err)
	}
	var items []string
	for day := 1; day <= 6; day++ {
		items = append(items, fmt.Sprintf(`{"played_at":"2026-01-%02dT00:00:00Z","track":{"id":"track-%d","name":"Song"}}`, day, day))
	}
	failHistory := false
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/v1/me/player/currently-playing" || failHistory {
			return &http.Response{StatusCode: 500, Body: http.NoBody}, nil
		}
		if r.URL.Path != "/v1/me/player/recently-played" || r.URL.Query().Get("limit") != "50" {
			t.Fatal("endpoint ou limite do histórico incorreto")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"items":[` + strings.Join(items, ",") + `]}`))}, nil
	})}
	s := &service{db: db, client: client, token: "test"}
	h := s.handler()
	checkHistory := func(ids []string, firstPlayedAt string) {
		t.Helper()
		s.updateRecent(context.Background())
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "http://127.0.0.1:8888/api/spotify/recent", nil))
		var tracks []Track
		err := json.Unmarshal(w.Body.Bytes(), &tracks)
		if w.Code != 200 || err != nil || len(tracks) != len(ids) || tracks[0].PlayedAt != firstPlayedAt {
			t.Fatalf("histórico incorreto: %d %s", w.Code, w.Body.String())
		}
		for i, id := range ids {
			if tracks[i].ID != id {
				t.Fatalf("posição %d: esperava %s, obtive %s", i+1, id, tracks[i].ID)
			}
		}
	}
	checkHistory([]string{"track-6", "track-5", "track-4", "track-3", "track-2"}, "2026-01-06T00:00:00Z")
	items = []string{
		`{"played_at":"2026-01-07T00:00:00Z","track":{"id":"track-3","name":"Song"}}`,
		items[2],
	}
	reordered := []string{"track-3", "track-6", "track-5", "track-4", "track-2"}
	checkHistory(reordered, "2026-01-07T00:00:00Z")
	failHistory = true
	checkHistory(reordered, "2026-01-07T00:00:00Z")
	var count int
	if err := db.QueryRow(`SELECT COUNT(*) FROM plays`).Scan(&count); err != nil || count != 5 {
		t.Fatalf("SQLite reteve %d registros, erro %v", count, err)
	}
}

func TestInitDBMigratesDuplicatePlays(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`
		CREATE TABLE plays (played_at TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL,
			artists TEXT NOT NULL, album TEXT NOT NULL, url TEXT NOT NULL);
		INSERT INTO plays VALUES
			('2026-01-01T00:00:00Z', 'graves', 'GRAVES', '[]', '', ''),
			('2026-01-03T00:00:00Z', 'graves', 'GRAVES', '[]', '', ''),
			('2026-01-02T00:00:00Z', 'another', 'Another song', '[]', '', '');
	`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := initDB(db); err != nil {
			t.Fatal(err)
		}
	}
	w := httptest.NewRecorder()
	s := &service{db: db}
	s.handler().ServeHTTP(w, httptest.NewRequest("GET", "http://127.0.0.1:8888/api/spotify/recent", nil))
	var tracks []Track
	if err := json.Unmarshal(w.Body.Bytes(), &tracks); w.Code != 200 || err != nil ||
		len(tracks) != 2 || tracks[0].ID != "graves" || tracks[0].PlayedAt != "2026-01-03T00:00:00Z" || tracks[1].ID != "another" {
		t.Fatalf("histórico migrado incorreto: %d %s", w.Code, w.Body.String())
	}
}

func TestInitialTrackYieldsToRealHistory(t *testing.T) {
	for _, id := range []string{initialTrack.ID, "other-track"} {
		t.Run(id, func(t *testing.T) {
			db, err := sql.Open("sqlite", ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			db.SetMaxOpenConns(1)
			client := &http.Client{Transport: transport(func(*http.Request) (*http.Response, error) {
				body := fmt.Sprintf(`{"items":[{"played_at":"2026-01-04T12:00:00Z","track":{"id":%q,"name":"First real play"}}]}`, id)
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
			})}
			s := &service{db: db, client: client}
			readTrack := func() Track {
				t.Helper()
				w := httptest.NewRecorder()
				s.handler().ServeHTTP(w, httptest.NewRequest("GET", "http://127.0.0.1:8888/api/spotify/recent", nil))
				var tracks []Track
				if err := json.Unmarshal(w.Body.Bytes(), &tracks); w.Code != http.StatusOK || err != nil || len(tracks) != 1 {
					t.Fatalf("expected one track, got %d %s", w.Code, w.Body.String())
				}
				return tracks[0]
			}
			for range 2 {
				if err := initDB(db); err != nil {
					t.Fatal(err)
				}
			}
			seed := readTrack()
			if seed.ID != initialTrack.ID || seed.PlayedAt != "" || seed.DurationMS != 148112 ||
				seed.ImageURL == "" || seed.PreviewURL == "" {
				t.Fatalf("incorrect initial track: %+v", seed)
			}
			s.updateRecent(context.Background())
			if err := initDB(db); err != nil {
				t.Fatal(err)
			}
			played := readTrack()
			if played.ID != id || played.Name != "First real play" || played.PlayedAt != "2026-01-04T12:00:00Z" {
				t.Fatalf("incorrect play history: %+v", played)
			}
		})
	}
}
