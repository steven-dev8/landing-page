package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProductionHTTP(t *testing.T) {
	const apiHost = "api.stevenn.app"
	const origin = "https://stevenn.app"
	const current = "/api/spotify/current"
	s := &service{
		httpConfig: httpConfig{publicHost: apiHost, allowedOrigin: origin},
		oauth:      &oauthManager{},
	}
	handler := s.handler()
	for _, tc := range []struct {
		name, method, host, path, origin, site, preflightMethod, preflightHeaders string
		status                                                                    int
		cors                                                                      bool
	}{
		{name: "public health", method: "GET", host: apiHost, path: "/healthz", status: 200},
		{name: "local health", method: "GET", host: "127.0.0.1:8080", path: "/healthz", status: 200},
		{name: "expected origin", method: "GET", host: apiHost, path: current, origin: origin, site: "same-site", status: 503, cors: true},
		{name: "preflight", method: "OPTIONS", host: apiHost, path: current, origin: origin, preflightMethod: "GET", status: 204, cors: true},
		{name: "unexpected method", method: "OPTIONS", host: apiHost, path: current, origin: origin, preflightMethod: "POST", status: 403, cors: true},
		{name: "unexpected header", method: "OPTIONS", host: apiHost, path: current, origin: origin, preflightMethod: "GET", preflightHeaders: "authorization", status: 403, cors: true},
		{name: "other origin", method: "GET", host: apiHost, path: current, origin: "https://preview.pages.dev", status: 403},
		{name: "no origin from browser cross site", method: "GET", host: apiHost, path: current, site: "cross-site", status: 403},
		{name: "cli", method: "GET", host: apiHost, path: current, status: 503},
		{name: "wrong host", method: "GET", host: "127.0.0.1:8080", path: current, status: 403},
		{name: "login disabled", method: "GET", host: apiHost, path: "/login", status: 404},
		{name: "callback disabled", method: "GET", host: apiHost, path: "/callback", status: 404},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, "http://"+tc.host+tc.path, nil)
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("Sec-Fetch-Site", tc.site)
			req.Header.Set("Access-Control-Request-Method", tc.preflightMethod)
			req.Header.Set("Access-Control-Request-Headers", tc.preflightHeaders)
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != tc.status || res.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("response: %d %s", res.Code, res.Body.String())
			}
			wantOrigin := ""
			if tc.cors {
				wantOrigin = origin
			}
			if got := res.Header().Get("Access-Control-Allow-Origin"); got != wantOrigin {
				t.Errorf("Access-Control-Allow-Origin = %q, want %q", got, wantOrigin)
			}
			if res.Code == http.StatusNoContent && (res.Body.Len() != 0 ||
				res.Header().Get("Access-Control-Allow-Methods") != "GET, HEAD") {
				t.Fatalf("invalid preflight: %v", res.Header())
			}
		})
	}
}

func TestHTTPConfigRequiresExplicitPublicDomain(t *testing.T) {
	t.Setenv("HTTP_ADDR", "")
	t.Setenv("HTTP_PUBLIC_HOST", "")
	t.Setenv("CORS_ALLOWED_ORIGIN", "")
	if got, err := readHTTPConfig(); err != nil || got.addr != "127.0.0.1:8888" {
		t.Fatalf("local config = %+v; err = %v", got, err)
	}
	t.Setenv("HTTP_ADDR", "0.0.0.0:8080")
	if _, err := readHTTPConfig(); err == nil {
		t.Fatal("accepted network listener without a public host")
	}
	t.Setenv("HTTP_PUBLIC_HOST", "api.stevenn.app")
	t.Setenv("CORS_ALLOWED_ORIGIN", "https://stevenn.app/")
	if _, err := readHTTPConfig(); err == nil {
		t.Fatal("accepted an origin with a trailing slash")
	}
	t.Setenv("CORS_ALLOWED_ORIGIN", "https://stevenn.app")
	if _, err := readHTTPConfig(); err != nil {
		t.Fatal(err)
	}
}
