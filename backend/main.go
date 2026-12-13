package main

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
)

const (
	activePollInterval = 2 * time.Minute
	idlePollInterval   = 10 * time.Minute
	recentPollInterval = 10 * time.Minute
	idleConfirmations  = 2
)

type Track struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Artists    []string `json:"artists"`
	Album      string   `json:"album"`
	URL        string   `json:"url"`
	PlayedAt   string   `json:"played_at,omitempty"`
	DurationMS int      `json:"duration_ms,omitempty"`
	ImageURL   string   `json:"image_url,omitempty"`
	PreviewURL string   `json:"preview_url,omitempty"`
}
type spotifyTrack struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Type       string `json:"type"`
	DurationMS int    `json:"duration_ms"`
	PreviewURL string `json:"preview_url"`
	Artists    []struct {
		Name string `json:"name"`
	} `json:"artists"`
	Album struct {
		Name   string `json:"name"`
		Images []struct {
			URL   string `json:"url"`
			Width int    `json:"width"`
		} `json:"images"`
	} `json:"album"`
	URLs struct {
		Spotify string `json:"spotify"`
	} `json:"external_urls"`
}

func convert(t spotifyTrack) Track {
	a := make([]string, 0, len(t.Artists))
	for _, v := range t.Artists {
		a = append(a, v.Name)
	}
	var imageURL string
	var distance int
	for _, image := range t.Album.Images {
		d := image.Width - 300
		if d < 0 {
			d = -d
		}
		if image.URL != "" && (imageURL == "" || d < distance) {
			imageURL, distance = image.URL, d
		}
	}
	return Track{ID: t.ID, Name: t.Name, Artists: a, Album: t.Album.Name, URL: t.URLs.Spotify,
		DurationMS: t.DurationMS, ImageURL: imageURL, PreviewURL: t.PreviewURL}
}

type service struct {
	httpConfig          httpConfig
	db                  *sql.DB
	client              *http.Client
	token               string
	oauth               *oauthManager
	mu                  sync.RWMutex
	current             *Track
	currentValidUntil   time.Time
	recentReady         bool
	retryUntil          time.Time
	nextCurrent         time.Time
	nextRecent          time.Time
	idleChecksRemaining int
}

func retryAfter(value string) time.Time {
	if seconds, err := strconv.ParseUint(value, 10, 31); err == nil && seconds > 0 {
		return time.Now().Add(time.Duration(seconds) * time.Second)
	}
	if deadline, err := http.ParseTime(value); err == nil && deadline.After(time.Now()) {
		return deadline
	}
	return time.Now().Add(time.Minute)
}

func (s *service) request(ctx context.Context, path string, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.spotify.com/v1/"+path, nil)
	if err != nil {
		return 0, err
	}
	token := s.token
	if s.oauth != nil {
		token, err = s.oauth.access(ctx, false)
		if err != nil {
			return 0, err
		}
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := s.client.Do(req)
	if err != nil {
		return 0, errors.New("Spotify indisponível")
	}
	if resp.StatusCode == 401 && s.oauth != nil {
		resp.Body.Close()
		token, err = s.oauth.access(ctx, true)
		if err != nil {
			return 401, err
		}
		req = req.Clone(ctx)
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err = s.client.Do(req)
		if err != nil {
			return 0, errors.New("Spotify indisponível")
		}
		if resp.StatusCode == http.StatusUnauthorized {
			s.oauth.reject(token)
		}
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusTooManyRequests {
		s.retryUntil = retryAfter(resp.Header.Get("Retry-After"))
		var limit struct {
			Error struct {
				Reason string `json:"reason"`
			} `json:"error"`
		}
		label := "limite de requisições do Spotify"
		if json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&limit) == nil && limit.Error.Reason == "QUOTA_EXCEEDED" {
			label = "cota do Spotify excedida"
		}
		return resp.StatusCode, fmt.Errorf("%s (HTTP 429); consultas pausadas até %s", label, s.retryUntil.Local().Format(time.RFC3339))
	}
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return resp.StatusCode, errors.New("token expirado, inválido ou sem permissões necessárias")
	}
	if resp.StatusCode == 204 {
		return 204, nil
	}
	if resp.StatusCode != 200 {
		return resp.StatusCode, errors.New("Spotify retornou erro")
	}
	if err = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(out); err != nil {
		return 0, errors.New("resposta inválida do Spotify")
	}
	return 200, nil
}
func (s *service) update(ctx context.Context, scheduledAt time.Time) {
	if ctx.Err() != nil || time.Now().Before(s.retryUntil) {
		return
	}
	if !scheduledAt.Before(s.nextCurrent) {
		s.updateCurrent(ctx, scheduledAt)
	}
	if ctx.Err() == nil && !time.Now().Before(s.retryUntil) && !scheduledAt.Before(s.nextRecent) {
		s.updateRecent(ctx)
		if !time.Now().Before(s.retryUntil) {
			s.nextRecent = scheduledAt.Add(recentPollInterval)
		}
	}
}

func (s *service) updateCurrent(ctx context.Context, scheduledAt time.Time) {
	var now struct {
		IsPlaying *bool         `json:"is_playing"`
		Item      *spotifyTrack `json:"item"`
	}
	status, err := s.request(ctx, "me/player/currently-playing", &now)
	if err == nil && status == http.StatusOK && now.IsPlaying == nil {
		err = errors.New("resposta inválida da música atual")
	}
	playing := err == nil && status == http.StatusOK && *now.IsPlaying
	switch {
	case playing:
		s.idleChecksRemaining = idleConfirmations
	case s.idleChecksRemaining > 0 && err != nil:
		s.idleChecksRemaining = idleConfirmations
	case s.idleChecksRemaining > 0:
		s.idleChecksRemaining--
	}
	interval := idlePollInterval
	if s.idleChecksRemaining > 0 {
		interval = activePollInterval
	}
	if !time.Now().Before(s.retryUntil) {
		s.nextCurrent = scheduledAt.Add(interval)
	}
	if err != nil {
		s.mu.Lock()
		s.current = nil
		s.currentValidUntil = time.Time{}
		s.mu.Unlock()
		log.Printf("atualização da música atual: %v", err)
		return
	}
	var current *Track
	if playing && now.Item != nil && now.Item.ID != "" &&
		(now.Item.Type == "" || now.Item.Type == "track") {
		t := convert(*now.Item)
		current = &t
	}
	payload, err := json.Marshal(current)
	if err != nil {
		log.Print("erro ao salvar música atual")
		return
	}
	s.mu.Lock()
	s.current = current
	s.currentValidUntil = time.Now().Add(2 * interval)
	s.mu.Unlock()
	if _, err = s.db.ExecContext(ctx, `INSERT INTO current_track (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`, string(payload)); err != nil {
		log.Print("erro ao salvar música atual")
	}
}

const recentOrder = "ORDER BY julianday(played_at) DESC, played_at DESC, id"
const recentSpotifyPath = "me/player/recently-played?limit=50"

var initialTrack = Track{
	ID:         "2DuWtGyGAhc9GIhLCkerZH",
	Name:       "All In My Head (feat. grandson)",
	Artists:    []string{"Whethan", "grandson"},
	Album:      "All In My Head (feat. grandson)",
	URL:        "https://open.spotify.com/track/2DuWtGyGAhc9GIhLCkerZH",
	DurationMS: 148112,
	ImageURL:   "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e0273417d182c4051a732fe0ac1",
	PreviewURL: "https://p.scdn.co/mp3-preview/4c661917967e6425c0df6283cf028bddae45a5ab",
}

func initDB(db *sql.DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var version int
	if err := tx.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version == 0 {
		// Keep the newest row per Spotify ID when upgrading the playback-event cache.
		_, err = tx.Exec(`
			CREATE TABLE IF NOT EXISTS plays (
				played_at TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL,
				artists TEXT NOT NULL, album TEXT NOT NULL, url TEXT NOT NULL
			);
			CREATE TABLE plays_v1 (
				id TEXT NOT NULL PRIMARY KEY, played_at TEXT NOT NULL, name TEXT NOT NULL,
				artists TEXT NOT NULL, album TEXT NOT NULL, url TEXT NOT NULL
			);
			INSERT INTO plays_v1 (id, played_at, name, artists, album, url)
			SELECT id, played_at, name, artists, album, url
			FROM (
				SELECT *, ROW_NUMBER() OVER (PARTITION BY id ` + recentOrder + `) AS position FROM plays
			) WHERE position = 1 ` + recentOrder + ` LIMIT 5;
			DROP TABLE plays;
			ALTER TABLE plays_v1 RENAME TO plays;
			PRAGMA user_version = 1;
		`)
		if err != nil {
			return err
		}
	}
	if version < 2 {
		if _, err := tx.Exec(`
			ALTER TABLE plays ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0;
			ALTER TABLE plays ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
			ALTER TABLE plays ADD COLUMN preview_url TEXT NOT NULL DEFAULT '';
			PRAGMA user_version = 2;
		`); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`CREATE TABLE IF NOT EXISTS current_track (
		id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL
	)`); err != nil {
		return err
	}
	// An empty timestamp marks the featured track until Spotify supplies a real play.
	track := initialTrack
	artists, _ := json.Marshal(track.Artists)
	if _, err := tx.Exec(`
		INSERT INTO plays (played_at, id, name, artists, album, url, duration_ms, image_url, preview_url)
		SELECT '', ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM plays)
	`, track.ID, track.Name, string(artists), track.Album, track.URL, track.DurationMS, track.ImageURL, track.PreviewURL); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *service) updateRecent(ctx context.Context) {
	var recent struct {
		Items []struct {
			Track    spotifyTrack `json:"track"`
			PlayedAt string       `json:"played_at"`
		} `json:"items"`
	}
	status, err := s.request(ctx, recentSpotifyPath, &recent)
	if err != nil {
		log.Printf("atualização do histórico: %v", err)
		return
	}
	if status != http.StatusOK || recent.Items == nil {
		log.Print("resposta de histórico inválida do Spotify")
		return
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		log.Print("erro ao salvar histórico")
		return
	}
	defer tx.Rollback()
	// Keep older distinct tracks when repeated listens fill Spotify's response window.
	for _, v := range recent.Items {
		if _, err := time.Parse(time.RFC3339Nano, v.PlayedAt); err != nil || v.Track.ID == "" {
			continue
		}
		t := convert(v.Track)
		artists, _ := json.Marshal(t.Artists)
		if _, err = tx.ExecContext(ctx, `
			INSERT INTO plays (played_at, id, name, artists, album, url, duration_ms, image_url, preview_url)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET played_at = excluded.played_at, name = excluded.name,
				artists = excluded.artists, album = excluded.album, url = excluded.url,
				duration_ms = excluded.duration_ms, image_url = excluded.image_url, preview_url = excluded.preview_url
			WHERE plays.played_at = '' OR (julianday(excluded.played_at), excluded.played_at) >=
				(julianday(plays.played_at), plays.played_at)
		`, v.PlayedAt, t.ID, t.Name, string(artists), t.Album, t.URL, t.DurationMS, t.ImageURL, t.PreviewURL); err != nil {
			log.Print("erro ao salvar histórico")
			return
		}
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM plays
		WHERE (played_at = '' AND EXISTS (SELECT 1 FROM plays WHERE played_at <> ''))
			OR id NOT IN (SELECT id FROM plays `+recentOrder+` LIMIT 5)`); err != nil {
		log.Print("erro ao limitar histórico")
		return
	}
	if err = tx.Commit(); err != nil {
		log.Print("erro ao salvar histórico")
		return
	}
	s.mu.Lock()
	s.recentReady = true
	s.mu.Unlock()
}

func jsonError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}

func (s *service) handler() http.Handler {
	mux := http.NewServeMux()
	if s.oauth != nil && s.httpConfig.publicHost == "" {
		mux.HandleFunc("GET /login", s.oauth.login)
		mux.HandleFunc("GET /callback", s.oauth.callback)
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "{\"status\":\"ok\"}\n")
	})
	mux.HandleFunc("GET /api/spotify/current", func(w http.ResponseWriter, r *http.Request) {
		s.mu.RLock()
		current, validUntil := s.current, s.currentValidUntil
		s.mu.RUnlock()
		if !time.Now().Before(validUntil) {
			jsonError(w, http.StatusServiceUnavailable, "Spotify indisponível")
			return
		}
		json.NewEncoder(w).Encode(current)
	})
	mux.HandleFunc("GET /api/spotify/recent", func(w http.ResponseWriter, r *http.Request) {
		rows, err := s.db.QueryContext(r.Context(), `SELECT id,name,artists,album,url,played_at,duration_ms,image_url,preview_url FROM plays `+recentOrder+` LIMIT 5`)
		if err != nil {
			jsonError(w, 500, "Histórico indisponível")
			return
		}
		defer rows.Close()
		tracks := []Track{}
		for rows.Next() {
			var t Track
			var artists string
			if rows.Scan(&t.ID, &t.Name, &artists, &t.Album, &t.URL, &t.PlayedAt, &t.DurationMS, &t.ImageURL, &t.PreviewURL) != nil ||
				json.Unmarshal([]byte(artists), &t.Artists) != nil {
				jsonError(w, 500, "Histórico indisponível")
				return
			}
			tracks = append(tracks, t)
		}
		if rows.Err() != nil {
			jsonError(w, 500, "Histórico indisponível")
			return
		}
		s.mu.RLock()
		ready := s.recentReady
		s.mu.RUnlock()
		if len(tracks) == 0 && !ready {
			jsonError(w, http.StatusServiceUnavailable, "Histórico ainda indisponível")
			return
		}
		json.NewEncoder(w).Encode(tracks)
	})
	return s.httpConfig.protect(mux)
}
func loadEnv(path string) error {
	f, err := os.Open(path)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			return errors.New("linha inválida no .env")
		}
		k = strings.TrimSpace(k)
		v = strings.Trim(strings.TrimSpace(v), "\"'")
		switch k {
		case "SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_ACCESS_TOKEN", "SPOTIFY_REFRESH_TOKEN":
			if _, exists := os.LookupEnv(k); !exists {
				if err := os.Setenv(k, v); err != nil {
					return err
				}
			}
		}
	}
	return sc.Err()
}
func main() {
	if len(os.Args) == 2 && os.Args[1] == "healthcheck" {
		cfg, err := readHTTPConfig()
		if err != nil || !checkHealth(cfg.addr) {
			os.Exit(1)
		}
		return
	}
	if err := loadEnv(".env"); err != nil {
		log.Fatal("Não foi possível ler .env")
	}
	cfg, err := readHTTPConfig()
	if err != nil {
		log.Fatal(err)
	}
	clientID, clientSecret := os.Getenv("SPOTIFY_CLIENT_ID"), os.Getenv("SPOTIFY_CLIENT_SECRET")
	if clientID == "" || clientSecret == "" || strings.ContainsAny(clientID+clientSecret, "\r\n") {
		log.Fatal("Configure SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET no .env")
	}
	if err := os.MkdirAll("data", 0700); err != nil {
		log.Fatal("Não foi possível criar diretório de dados")
	}
	path := filepath.Join("data", "spotify.sql")
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		log.Fatal("Não foi possível abrir banco")
	}
	f.Close()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		log.Fatal("Não foi possível abrir banco")
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if err = initDB(db); err != nil {
		log.Fatalf("Não foi possível inicializar banco: %v", err)
	}
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	auth := &oauthManager{
		clientID: clientID, clientSecret: clientSecret, client: client,
		path: filepath.Join("data", "tokens.json"),
		tokens: oauthTokens{
			AccessToken:  os.Getenv("SPOTIFY_ACCESS_TOKEN"),
			RefreshToken: os.Getenv("SPOTIFY_REFRESH_TOKEN"),
		},
	}
	if err := auth.load(); err != nil {
		log.Fatal("Não foi possível ler a autorização salva")
	}
	s := &service{db: db, oauth: auth, client: client, httpConfig: cfg}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	listener, err := net.Listen("tcp", cfg.addr)
	if err != nil {
		log.Fatal("Não foi possível iniciar servidor HTTP")
	}
	pollDone := make(chan struct{})
	go func() {
		defer close(pollDone)
		started := time.Now()
		tick := time.NewTicker(activePollInterval)
		defer tick.Stop()
		s.update(ctx, started)
		for {
			select {
			case <-ctx.Done():
				return
			case scheduledAt := <-tick.C:
				s.update(ctx, scheduledAt)
			}
		}
	}()
	server := &http.Server{Handler: s.handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if server.Shutdown(shutdown) != nil {
			_ = server.Close()
		}
	}()
	log.Printf("Spotify API escutando em %s", listener.Addr())
	if cfg.publicHost == "" {
		log.Print("Autorize em http://127.0.0.1:8888/login")
	}
	if err = server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal("Servidor encerrado por erro")
	}
	<-shutdownDone
	<-pollDone
}
