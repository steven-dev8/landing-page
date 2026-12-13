package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const redirectURI = "http://127.0.0.1:8888/callback"

var (
	errSpotifyAuthorization = errors.New("autorize sua conta em /login")
	errInvalidGrant         = errors.New("Spotify recusou o código ou o refresh token")
)

type oauthTokens struct {
	AccessToken  string    `json:"access_token"`
	RefreshToken string    `json:"refresh_token"`
	Expiry       time.Time `json:"expiry"`
}
type oauthManager struct {
	mu                     sync.Mutex
	clientID, clientSecret string
	client                 *http.Client
	path                   string
	tokens                 oauthTokens
	states                 map[string]time.Time
	refreshAfter           time.Time
	reauthorize            bool
}

func (a *oauthManager) load() error {
	b, e := os.ReadFile(a.path)
	if os.IsNotExist(e) {
		return nil
	}
	if e != nil {
		return e
	}
	if len(b) > 16384 {
		return errors.New("arquivo inválido")
	}
	var saved oauthTokens
	if err := json.Unmarshal(b, &saved); err != nil {
		return err
	}
	a.tokens = saved
	return nil
}
func (a *oauthManager) save(t oauthTokens) error {
	b, e := json.Marshal(t)
	if e != nil {
		return e
	}
	f, e := os.CreateTemp(filepath.Dir(a.path), ".tokens-*")
	if e != nil {
		return e
	}
	name := f.Name()
	defer os.Remove(name)
	if e = f.Chmod(0600); e == nil {
		_, e = f.Write(b)
	}
	if e == nil {
		e = f.Sync()
	}
	if x := f.Close(); e == nil {
		e = x
	}
	if e != nil {
		return e
	}
	return os.Rename(name, a.path)
}
func (a *oauthManager) exchange(ctx context.Context, form url.Values, old string) (oauthTokens, error) {
	req, e := http.NewRequestWithContext(ctx, "POST", "https://accounts.spotify.com/api/token", strings.NewReader(form.Encode()))
	if e != nil {
		return oauthTokens{}, errors.New("falha de autorização")
	}
	req.SetBasicAuth(a.clientID, a.clientSecret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, e := a.client.Do(req)
	if e != nil {
		return oauthTokens{}, errors.New("Spotify indisponível")
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusTooManyRequests {
		a.refreshAfter = retryAfter(res.Header.Get("Retry-After"))
		return oauthTokens{}, errors.New("limite do Spotify atingido na renovação")
	}
	if res.StatusCode != http.StatusOK {
		var failure struct {
			Code string `json:"error"`
		}
		_ = json.NewDecoder(io.LimitReader(res.Body, 4096)).Decode(&failure)
		switch failure.Code {
		case "invalid_grant":
			return oauthTokens{}, errInvalidGrant
		case "invalid_client":
			return oauthTokens{}, errors.New("Spotify recusou as credenciais do aplicativo")
		default:
			return oauthTokens{}, errors.New("Spotify não emitiu o token")
		}
	}
	var v struct {
		Access  string `json:"access_token"`
		Refresh string `json:"refresh_token"`
		Type    string `json:"token_type"`
		Expires int    `json:"expires_in"`
		Scope   string `json:"scope"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 16384)).Decode(&v) != nil || v.Access == "" || v.Expires <= 0 || v.Expires > 86400 || !strings.EqualFold(v.Type, "bearer") {
		return oauthTokens{}, errors.New("resposta de autorização inválida")
	}
	if v.Refresh == "" {
		v.Refresh = old
	}
	if v.Refresh == "" {
		return oauthTokens{}, errors.New("refresh token ausente")
	}
	if form.Get("grant_type") == "authorization_code" {
		scopes := map[string]bool{}
		for _, x := range strings.Fields(v.Scope) {
			scopes[x] = true
		}
		if !scopes["user-read-currently-playing"] || !scopes["user-read-recently-played"] {
			return oauthTokens{}, errors.New("permissões insuficientes")
		}
	}
	return oauthTokens{v.Access, v.Refresh, time.Now().Add(time.Duration(v.Expires) * time.Second)}, nil
}
func (a *oauthManager) access(ctx context.Context, force bool) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.reauthorize {
		return "", errSpotifyAuthorization
	}
	// A token supplied in .env has no expiry metadata. Use it until Spotify returns 401.
	if !force && a.tokens.AccessToken != "" && (a.tokens.Expiry.IsZero() || time.Until(a.tokens.Expiry) > time.Minute) {
		return a.tokens.AccessToken, nil
	}
	if a.tokens.RefreshToken == "" {
		if force {
			a.reauthorize = true
		}
		return "", errSpotifyAuthorization
	}
	if time.Now().Before(a.refreshAfter) {
		return "", errors.New("renovação do Spotify temporariamente limitada")
	}
	t, e := a.exchange(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {a.tokens.RefreshToken}}, a.tokens.RefreshToken)
	if errors.Is(e, errInvalidGrant) {
		a.tokens = oauthTokens{}
		a.reauthorize = true
		// Persist the empty state so a revoked token in .env isn't retried after restart.
		if err := a.save(a.tokens); err != nil {
			return "", errors.New("refresh token recusado e houve falha ao limpar a autorização salva")
		}
		return "", errSpotifyAuthorization
	}
	if e != nil {
		return "", e
	}
	a.tokens = t
	if a.save(t) != nil {
		return "", errors.New("não foi possível guardar tokens")
	}
	return t.AccessToken, nil
}

func (a *oauthManager) reject(accessToken string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.tokens.AccessToken == accessToken {
		a.reauthorize = true
	}
}

func (a *oauthManager) login(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		http.Error(w, "Requisição não permitida", 403)
		return
	}
	b := make([]byte, 32)
	if _, e := rand.Read(b); e != nil {
		http.Error(w, "Falha ao iniciar autorização", 500)
		return
	}
	state := base64.RawURLEncoding.EncodeToString(b)
	a.mu.Lock()
	if a.states == nil {
		a.states = map[string]time.Time{}
	}
	for k, v := range a.states {
		if time.Now().After(v) {
			delete(a.states, k)
		}
	}
	if len(a.states) >= 128 {
		a.mu.Unlock()
		http.Error(w, "Muitas autorizações pendentes", http.StatusTooManyRequests)
		return
	}
	a.states[state] = time.Now().Add(10 * time.Minute)
	a.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: "spotify_oauth_state", Value: state, Path: "/callback", HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 600})
	q := url.Values{"client_id": {a.clientID}, "response_type": {"code"}, "redirect_uri": {redirectURI}, "scope": {"user-read-currently-playing user-read-recently-played"}, "state": {state}}
	http.Redirect(w, r, "https://accounts.spotify.com/authorize?"+q.Encode(), 302)
}
func (a *oauthManager) callback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Referrer-Policy", "no-referrer")
	http.SetCookie(w, &http.Cookie{Name: "spotify_oauth_state", Path: "/callback", HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: -1})
	c, e := r.Cookie("spotify_oauth_state")
	state := r.URL.Query().Get("state")
	if e != nil || state == "" || subtle.ConstantTimeCompare([]byte(state), []byte(c.Value)) != 1 {
		http.Error(w, "Autorização inválida; reinicie em /login", 400)
		return
	}
	a.mu.Lock()
	expiry, ok := a.states[state]
	delete(a.states, state)
	a.mu.Unlock()
	if !ok || time.Now().After(expiry) {
		http.Error(w, "Autorização inválida ou expirada; reinicie em /login", 400)
		return
	}
	if r.URL.Query().Get("error") == "server_error" {
		http.Error(w, "O Spotify retornou server_error durante a autorização. Tente novamente mais tarde.", 502)
		return
	}
	if r.URL.Query().Get("error") == "access_denied" {
		http.Error(w, "Spotify negou a autorização. Verifique a conta e as permissões do aplicativo no painel.", 400)
		return
	}
	if r.URL.Query().Get("error") != "" || r.URL.Query().Get("code") == "" {
		http.Error(w, "Autorização inválida ou recusada", 400)
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	t, e := a.exchange(r.Context(), url.Values{"grant_type": {"authorization_code"}, "code": {r.URL.Query().Get("code")}, "redirect_uri": {redirectURI}}, "")
	if e != nil {
		http.Error(w, "Não foi possível concluir a autorização", 502)
		return
	}
	if a.save(t) != nil {
		http.Error(w, "Não foi possível salvar a autorização", 500)
		return
	}
	a.tokens = t
	a.reauthorize = false
	a.refreshAfter = time.Time{}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	io.WriteString(w, "Conta autorizada. Você pode fechar esta página.\n")
}
