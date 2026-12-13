package main

import (
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type httpConfig struct {
	addr, publicHost, allowedOrigin string
}

func readHTTPConfig() (httpConfig, error) {
	cfg := httpConfig{
		addr:          os.Getenv("HTTP_ADDR"),
		publicHost:    strings.ToLower(os.Getenv("HTTP_PUBLIC_HOST")),
		allowedOrigin: os.Getenv("CORS_ALLOWED_ORIGIN"),
	}
	if cfg.addr == "" {
		cfg.addr = "127.0.0.1:8888"
	}
	listenHost, _, err := net.SplitHostPort(cfg.addr)
	if err != nil {
		return cfg, errors.New("HTTP_ADDR deve conter host e porta")
	}
	if cfg.publicHost == "" && cfg.allowedOrigin == "" && isLoopback(listenHost) {
		return cfg, nil
	}
	if cfg.publicHost == "" || strings.ContainsAny(cfg.publicHost, ":/?#@ \t\r\n") {
		return cfg, errors.New("configure HTTP_PUBLIC_HOST com o domínio público")
	}
	origin, err := url.Parse(cfg.allowedOrigin)
	if err != nil || origin.Scheme != "https" || origin.Hostname() == "" || origin.User != nil ||
		cfg.allowedOrigin != "https://"+origin.Host {
		return cfg, errors.New("configure CORS_ALLOWED_ORIGIN com uma origem HTTPS exata")
	}
	return cfg, nil
}

func isLoopback(host string) bool {
	return host == "localhost" || net.ParseIP(host).IsLoopback()
}

func isSpotifyReadRoute(path string) bool {
	return path == "/api/spotify/current" || path == "/api/spotify/recent"
}

func (cfg httpConfig) protect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		w.Header().Set("Referrer-Policy", "no-referrer")

		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		host = strings.ToLower(host)
		allowedHost := host == cfg.publicHost && cfg.publicHost != ""
		if !allowedHost && !(isLoopback(host) && (cfg.publicHost == "" || r.URL.Path == "/healthz")) {
			jsonError(w, http.StatusForbidden, "Host não permitido")
			return
		}

		apiRoute := isSpotifyReadRoute(r.URL.Path)
		if apiRoute {
			w.Header().Add("Vary", "Origin")
		}
		origin := r.Header.Get("Origin")
		if origin != "" {
			if !apiRoute || origin != cfg.allowedOrigin {
				jsonError(w, http.StatusForbidden, "Origem não permitida")
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
		} else if apiRoute && r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			jsonError(w, http.StatusForbidden, "Origem não permitida")
			return
		}

		if apiRoute && r.Method == http.MethodOptions && origin != "" {
			w.Header().Add("Vary", "Access-Control-Request-Method")
			w.Header().Add("Vary", "Access-Control-Request-Headers")
			method := r.Header.Get("Access-Control-Request-Method")
			if (method != http.MethodGet && method != http.MethodHead) || r.Header.Get("Access-Control-Request-Headers") != "" {
				jsonError(w, http.StatusForbidden, "Preflight não permitido")
				return
			}
			w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func checkHealth(addr string) bool {
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	client := &http.Client{
		Timeout:       2 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	response, err := client.Get("http://" + net.JoinHostPort("127.0.0.1", port) + "/healthz")
	if err != nil {
		return false
	}
	defer response.Body.Close()
	return response.StatusCode == http.StatusOK
}
