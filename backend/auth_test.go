package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestOAuthCallbackAndRefresh(t *testing.T) {
	calls := 0
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		calls++
		id, secret, ok := r.BasicAuth()
		if !ok || id != "id" || secret != "secret" {
			t.Fatal("credentials missing")
		}
		if r.URL.Host != "accounts.spotify.com" {
			t.Fatal("unexpected host")
		}
		r.ParseForm()
		body := `{"access_token":"first","refresh_token":"refresh","token_type":"Bearer","expires_in":3600,"scope":"user-read-currently-playing user-read-recently-played"}`
		if r.Form.Get("grant_type") == "refresh_token" {
			if r.Form.Get("refresh_token") != "refresh" {
				t.Fatal("wrong refresh")
			}
			body = `{"access_token":"second","token_type":"Bearer","expires_in":3600}`
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	path := filepath.Join(t.TempDir(), "tokens.json")
	a := &oauthManager{clientID: "id", clientSecret: "secret", client: client, path: path}
	w := httptest.NewRecorder()
	a.login(w, httptest.NewRequest("GET", "http://127.0.0.1:8888/login", nil))
	redirect, e := url.Parse(w.Header().Get("Location"))
	if e != nil || redirect.Query().Get("redirect_uri") != redirectURI {
		t.Fatal("invalid redirect")
	}
	cookie := w.Result().Cookies()[0]
	state := redirect.Query().Get("state")
	bad := httptest.NewRequest("GET", "http://127.0.0.1:8888/callback?state=wrong&code=x", nil)
	bad.AddCookie(cookie)
	bw := httptest.NewRecorder()
	a.callback(bw, bad)
	if bw.Code != 400 || calls != 0 {
		t.Fatal("state mismatch accepted")
	}
	req := httptest.NewRequest("GET", "http://127.0.0.1:8888/callback?state="+url.QueryEscape(state)+"&code=ok", nil)
	req.AddCookie(cookie)
	out := httptest.NewRecorder()
	a.callback(out, req)
	if out.Code != 200 {
		t.Fatalf("callback %d", out.Code)
	}
	if strings.Contains(out.Body.String(), "first") {
		t.Fatal("token leaked")
	}
	fi, e := os.Stat(path)
	if e != nil || fi.Mode().Perm() != 0600 {
		t.Fatal("insecure token file")
	}
	replay := httptest.NewRecorder()
	a.callback(replay, req)
	if replay.Code != 400 {
		t.Fatal("state replay accepted")
	}
	a.tokens.Expiry = time.Now().Add(-time.Minute)
	token, e := a.access(context.Background(), false)
	if e != nil || token != "second" || calls != 2 {
		t.Fatalf("refresh failed: %v", e)
	}
	stored, _ := os.ReadFile(path)
	var persisted oauthTokens
	if json.Unmarshal(stored, &persisted) != nil || persisted.RefreshToken != "refresh" || persisted.AccessToken != "second" {
		t.Fatal("refresh not persisted")
	}
}

func TestEnvTokensAndUnauthorizedRetry(t *testing.T) {
	for _, key := range []string{"SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_ACCESS_TOKEN", "SPOTIFY_REFRESH_TOKEN"} {
		t.Setenv(key, "")
		if err := os.Unsetenv(key); err != nil {
			t.Fatal(err)
		}
	}
	dir := t.TempDir()
	envFile := filepath.Join(dir, ".env")
	env := "SPOTIFY_CLIENT_ID=client\nSPOTIFY_CLIENT_SECRET=secret\nSPOTIFY_ACCESS_TOKEN=expired\nSPOTIFY_REFRESH_TOKEN=seed\n"
	if err := os.WriteFile(envFile, []byte(env), 0600); err != nil {
		t.Fatal(err)
	}
	if err := loadEnv(envFile); err != nil {
		t.Fatal(err)
	}
	var calls []string
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		status, body := http.StatusUnauthorized, ""
		switch r.URL.Host {
		case "accounts.spotify.com":
			id, secret, ok := r.BasicAuth()
			if err := r.ParseForm(); err != nil || !ok || id != "client" || secret != "secret" ||
				r.Form.Get("grant_type") != "refresh_token" || r.Form.Get("refresh_token") != "seed" {
				t.Fatal("requisição de renovação inválida")
			}
			calls = append(calls, "refresh")
			status, body = http.StatusOK, `{"access_token":"renewed","refresh_token":"rotated","token_type":"Bearer","expires_in":3600}`
		case "api.spotify.com":
			calls = append(calls, r.Header.Get("Authorization"))
			if r.Header.Get("Authorization") == "Bearer renewed" {
				status = http.StatusNoContent
			}
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	a := &oauthManager{
		clientID: os.Getenv("SPOTIFY_CLIENT_ID"), clientSecret: os.Getenv("SPOTIFY_CLIENT_SECRET"),
		client: client, path: filepath.Join(dir, "tokens.json"),
		tokens: oauthTokens{AccessToken: os.Getenv("SPOTIFY_ACCESS_TOKEN"), RefreshToken: os.Getenv("SPOTIFY_REFRESH_TOKEN")},
	}
	s := &service{oauth: a, client: client}
	status, err := s.request(context.Background(), "me/player/currently-playing", nil)
	if status != http.StatusNoContent || err != nil || strings.Join(calls, ",") != "Bearer expired,refresh,Bearer renewed" {
		t.Fatalf("status=%d err=%v chamadas=%v", status, err, calls)
	}
	restarted := &oauthManager{path: a.path, tokens: oauthTokens{RefreshToken: "seed"}}
	if err := restarted.load(); err != nil || restarted.tokens.RefreshToken != "rotated" {
		t.Fatal("refresh token novo não foi preservado")
	}
}

func TestRevokedRefreshStopsRetries(t *testing.T) {
	calls := 0
	client := &http.Client{Transport: transport(func(*http.Request) (*http.Response, error) {
		calls++
		return &http.Response{StatusCode: http.StatusBadRequest, Body: io.NopCloser(strings.NewReader(`{"error":"invalid_grant"}`))}, nil
	})}
	path := filepath.Join(t.TempDir(), "tokens.json")
	a := &oauthManager{path: path, client: client, tokens: oauthTokens{RefreshToken: "revoked"}}
	ctx := context.Background()
	for range 2 {
		if _, err := a.access(ctx, false); !errors.Is(err, errSpotifyAuthorization) {
			t.Fatalf("esperava nova autorização, obtive %v", err)
		}
	}
	restarted := &oauthManager{path: path, client: client, tokens: oauthTokens{RefreshToken: "revoked"}}
	if err := restarted.load(); err != nil {
		t.Fatal(err)
	}
	if _, err := restarted.access(ctx, false); !errors.Is(err, errSpotifyAuthorization) || calls != 1 {
		t.Fatalf("refresh revogado foi reutilizado: %d chamadas, erro %v", calls, err)
	}
}
