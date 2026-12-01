package http

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/thakornt/rep-right/apps/api/internal/auth"
)

var testUser = auth.User{
	ID: uuid.MustParse("11111111-1111-1111-1111-111111111111"), Email: "a@example.com", DisplayName: "A",
	PictureURL: "https://lh3.googleusercontent.com/a/x", Providers: []string{"google"},
}

// fakeAuth accepts id token "good", refresh token "r1" and access token "a1".
type fakeAuth struct {
	loggedOut string
	deleted   uuid.UUID
	meErr     error
	err       error // forced internal error

	noProviders             bool
	lineRedirect, lineNonce string
}

func (f *fakeAuth) session(refresh string) auth.Session {
	return auth.Session{
		AccessToken: "a1", AccessExpiresAt: time.Now().Add(15 * time.Minute),
		RefreshToken: refresh, RefreshExpiresAt: time.Now().Add(30 * 24 * time.Hour),
	}
}

func (f *fakeAuth) LoginWithGoogle(_ context.Context, idToken string) (auth.User, auth.Session, error) {
	if f.err != nil {
		return auth.User{}, auth.Session{}, f.err
	}
	if idToken != "good" {
		return auth.User{}, auth.Session{}, auth.ErrInvalidGoogleToken
	}
	return testUser, f.session("r1"), nil
}

func (f *fakeAuth) Providers() auth.Providers {
	return auth.Providers{GoogleCode: !f.noProviders, Line: !f.noProviders}
}

func (f *fakeAuth) LoginWithGoogleCode(_ context.Context, code string) (auth.User, auth.Session, error) {
	switch {
	case f.noProviders:
		return auth.User{}, auth.Session{}, auth.ErrProviderDisabled
	case code != "gc":
		return auth.User{}, auth.Session{}, auth.ErrInvalidGoogleToken
	}
	return testUser, f.session("r1"), nil
}

func (f *fakeAuth) StartLine(redirectURI string) (auth.LineStart, error) {
	if f.noProviders {
		return auth.LineStart{}, auth.ErrProviderDisabled
	}
	return auth.LineStart{URL: "https://access.line.me/authorize?redirect_uri=" + redirectURI, State: "st", Nonce: "no"}, nil
}

// LoginWithLine accepts code "lc" and records what it was given.
func (f *fakeAuth) LoginWithLine(_ context.Context, code, redirectURI, nonce string) (auth.User, auth.Session, error) {
	f.lineRedirect, f.lineNonce = redirectURI, nonce
	if code != "lc" {
		return auth.User{}, auth.Session{}, auth.ErrInvalidLineLogin
	}
	return testUser, f.session("r1"), nil
}

func (f *fakeAuth) Refresh(_ context.Context, raw string) (auth.Session, error) {
	if raw == "raced" {
		return auth.Session{}, auth.ErrRefreshRaced
	}
	switch raw {
	case "r1":
		return f.session("r2"), nil
	case "":
		return auth.Session{}, auth.ErrRefreshNoCookie
	case "expired":
		return auth.Session{}, auth.ErrRefreshExpired
	}
	return auth.Session{}, auth.ErrRefreshUnknown
}

func (f *fakeAuth) Logout(_ context.Context, raw string) error { f.loggedOut = raw; return nil }

func (f *fakeAuth) ParseAccessToken(raw string) (uuid.UUID, error) {
	if raw != "a1" {
		return uuid.Nil, auth.ErrInvalidAccessToken
	}
	return testUser.ID, nil
}

func (f *fakeAuth) Me(context.Context, uuid.UUID) (auth.User, error) { return testUser, f.meErr }

func (f *fakeAuth) UpdateDisplayName(_ context.Context, _ uuid.UUID, name string) (auth.User, error) {
	clean, err := auth.CleanDisplayName(name)
	if err != nil {
		return auth.User{}, err
	}
	u := testUser
	u.DisplayName = clean
	return u, nil
}

func (f *fakeAuth) DeleteAccount(_ context.Context, id uuid.UUID) error { f.deleted = id; return nil }

func newAuthRouter(f *fakeAuth) *gin.Engine {
	gin.SetMode(gin.TestMode)
	return NewRouter(Deps{
		Log:            slog.New(slog.NewTextHandler(io.Discard, nil)),
		DB:             fakePinger{},
		AllowedOrigins: []string{"http://localhost:3000"},
		Auth:           f,
		Cookie:         CookieConfig{Secure: true},
	})
}

func send(r http.Handler, method, path, body string, header http.Header) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range header {
		req.Header[k] = v
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func refreshCookieOf(t *testing.T, w *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	for _, c := range w.Result().Cookies() {
		if c.Name == refreshCookie {
			return c
		}
	}
	t.Fatalf("no %s cookie in %v", refreshCookie, w.Header())
	return nil
}

func TestGoogleLoginSetsSecureCookie(t *testing.T) {
	w := send(newAuthRouter(&fakeAuth{}), http.MethodPost, "/v1/auth/google", `{"id_token":"good"}`, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d %s", w.Code, w.Body)
	}
	var body tokenJSON
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.AccessToken != "a1" || body.TokenType != "Bearer" || body.User == nil || body.User.Email != "a@example.com" {
		t.Errorf("body = %s", w.Body)
	}
	if body.ExpiresIn < 890 || body.ExpiresIn > 900 {
		t.Errorf("expires_in = %d, want ~900", body.ExpiresIn)
	}
	if strings.Contains(w.Body.String(), "r1") {
		t.Error("refresh token must only travel in the cookie")
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Error("token responses must not be cached")
	}
	c := refreshCookieOf(t, w)
	if c.Value != "r1" || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.Domain != "" {
		t.Errorf("cookie = %+v", c)
	}
	if c.MaxAge < 29*24*3600 {
		t.Errorf("cookie MaxAge = %d, want ~30 days", c.MaxAge)
	}
}

func TestGoogleLoginErrors(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	cases := []struct {
		body   string
		status int
		code   string
	}{
		{`{}`, http.StatusBadRequest, CodeInvalidRequest},
		{`not json`, http.StatusBadRequest, CodeInvalidRequest},
		{`{"id_token":"forged"}`, http.StatusUnauthorized, CodeInvalidGoogleToken},
		{`{"id_token":"` + strings.Repeat("x", 20<<10) + `"}`, http.StatusBadRequest, CodeInvalidRequest},
	}
	for _, tc := range cases {
		w := send(r, http.MethodPost, "/v1/auth/google", tc.body, nil)
		if w.Code != tc.status || decodeError(t, w).Code != tc.code {
			t.Errorf("body %.20q: got %d %s, want %d %s", tc.body, w.Code, w.Body, tc.status, tc.code)
		}
	}

	w := send(newAuthRouter(&fakeAuth{err: errors.New("db down")}), http.MethodPost, "/v1/auth/google", `{"id_token":"good"}`, nil)
	if w.Code != http.StatusInternalServerError || strings.Contains(w.Body.String(), "db down") {
		t.Errorf("internal errors must not leak details: %d %s", w.Code, w.Body)
	}
}

func TestRefreshRotatesCookie(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	w := send(r, http.MethodPost, "/v1/auth/refresh", "", http.Header{"Cookie": {refreshCookie + "=r1"}})
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d %s", w.Code, w.Body)
	}
	if c := refreshCookieOf(t, w); c.Value != "r2" {
		t.Errorf("cookie not rotated: %+v", c)
	}
	var body tokenJSON
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	if body.AccessToken != "a1" || body.User != nil {
		t.Errorf("body = %s", w.Body)
	}
}

func TestRefreshInvalidClearsCookie(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	for _, h := range []http.Header{nil, {"Cookie": {refreshCookie + "=stolen"}}} {
		w := send(r, http.MethodPost, "/v1/auth/refresh", "", h)
		if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != CodeInvalidRefreshToken {
			t.Fatalf("got %d %s", w.Code, w.Body)
		}
		if c := refreshCookieOf(t, w); c.MaxAge >= 0 || c.Value != "" {
			t.Errorf("cookie should be cleared: %+v", c)
		}
	}
}

// A lost session is logged with its reason, so production logs can say why
// someone had to sign in again. A visitor without a cookie is not logged.
func TestRefreshRejectionIsLoggedWithReason(t *testing.T) {
	var logs bytes.Buffer
	gin.SetMode(gin.TestMode)
	r := NewRouter(Deps{
		Log:            slog.New(slog.NewTextHandler(&logs, nil)),
		DB:             fakePinger{},
		AllowedOrigins: []string{"http://localhost:3000"},
		Auth:           &fakeAuth{},
		Cookie:         CookieConfig{Secure: true},
	})
	send(r, http.MethodPost, "/v1/auth/refresh", "", nil)
	if strings.Contains(logs.String(), "refresh rejected") {
		t.Errorf("no cookie must not be logged: %s", logs.String())
	}
	send(r, http.MethodPost, "/v1/auth/refresh", "", http.Header{"Cookie": {refreshCookie + "=expired"}})
	if !strings.Contains(logs.String(), "refresh rejected") || !strings.Contains(logs.String(), "expired") {
		t.Errorf("want a refresh rejected line with the reason, got: %s", logs.String())
	}
	if strings.Contains(logs.String(), "=expired") {
		t.Error("the token itself must never be logged")
	}
}

func TestRefreshRacedKeepsCookie(t *testing.T) {
	w := send(newAuthRouter(&fakeAuth{}), http.MethodPost, "/v1/auth/refresh", "", http.Header{"Cookie": {refreshCookie + "=raced"}})
	if w.Code != http.StatusConflict || decodeError(t, w).Code != CodeRefreshRaced {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
	// The other tab's response set the new cookie; this one must not wipe it.
	for _, c := range w.Result().Cookies() {
		if c.Name == refreshCookie {
			t.Errorf("a raced refresh must not touch the cookie: %+v", c)
		}
	}
}

func TestLogoutRevokesAndClears(t *testing.T) {
	f := &fakeAuth{}
	w := send(newAuthRouter(f), http.MethodPost, "/v1/auth/logout", "", http.Header{"Cookie": {refreshCookie + "=r1"}})
	if w.Code != http.StatusNoContent || f.loggedOut != "r1" {
		t.Fatalf("got %d, loggedOut=%q", w.Code, f.loggedOut)
	}
	if c := refreshCookieOf(t, w); c.MaxAge >= 0 {
		t.Errorf("cookie should be cleared: %+v", c)
	}
}

func TestMeRequiresBearerToken(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	for _, h := range []http.Header{
		nil,
		{"Authorization": {"a1"}},
		{"Authorization": {"Bearer "}},
		{"Authorization": {"Bearer expired"}},
		// The refresh cookie alone must never authenticate API calls.
		{"Cookie": {refreshCookie + "=r1"}},
	} {
		w := send(r, http.MethodGet, "/v1/me", "", h)
		if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != CodeUnauthorized {
			t.Errorf("header %v: got %d %s", h, w.Code, w.Body)
		}
	}

	w := send(r, http.MethodGet, "/v1/me", "", http.Header{"Authorization": {"Bearer a1"}})
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d %s", w.Code, w.Body)
	}
	var u userJSON
	if err := json.Unmarshal(w.Body.Bytes(), &u); err != nil || u.ID != testUser.ID || u.Email != testUser.Email {
		t.Errorf("body = %s", w.Body)
	}
}

func TestMeForDeletedUser(t *testing.T) {
	r := newAuthRouter(&fakeAuth{meErr: auth.ErrUserNotFound})
	w := send(r, http.MethodGet, "/v1/me", "", http.Header{"Authorization": {"Bearer a1"}})
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
}

func TestDeleteMe(t *testing.T) {
	f := &fakeAuth{}
	r := newAuthRouter(f)
	if w := send(r, http.MethodDelete, "/v1/me", "", nil); w.Code != http.StatusUnauthorized {
		t.Fatalf("delete without token: %d", w.Code)
	}
	w := send(r, http.MethodDelete, "/v1/me", "", http.Header{"Authorization": {"Bearer a1"}})
	if w.Code != http.StatusNoContent || f.deleted != testUser.ID {
		t.Fatalf("got %d, deleted=%v", w.Code, f.deleted)
	}
	if c := refreshCookieOf(t, w); c.MaxAge >= 0 {
		t.Errorf("cookie should be cleared: %+v", c)
	}
}

func cookieNamed(w *httptest.ResponseRecorder, name string) *http.Cookie {
	for _, c := range w.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func TestProvidersEndpoint(t *testing.T) {
	w := send(newAuthRouter(&fakeAuth{}), http.MethodGet, "/v1/auth/providers", "", nil)
	if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != `{"google_code":true,"line":true}` {
		t.Errorf("got %d %s", w.Code, w.Body)
	}
}

func TestGoogleCodeLogin(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	w := send(r, http.MethodPost, "/v1/auth/google", `{"code":"gc"}`, nil)
	if w.Code != http.StatusOK || refreshCookieOf(t, w).Value != "r1" {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
	for body, want := range map[string]string{
		`{"code":"bad"}`:                  CodeInvalidGoogleToken,
		`{"code":"gc","id_token":"good"}`: CodeInvalidRequest,
	} {
		if got := decodeError(t, send(r, http.MethodPost, "/v1/auth/google", body, nil)).Code; got != want {
			t.Errorf("%s: code = %s, want %s", body, got, want)
		}
	}
	w = send(newAuthRouter(&fakeAuth{noProviders: true}), http.MethodPost, "/v1/auth/google", `{"code":"gc"}`, nil)
	if w.Code != http.StatusNotFound || decodeError(t, w).Code != CodeProviderDisabled {
		t.Errorf("disabled: got %d %s", w.Code, w.Body)
	}
}

func TestLineStartSetsStateCookie(t *testing.T) {
	w := send(newAuthRouter(&fakeAuth{}), http.MethodPost, "/v1/auth/line/start",
		`{"redirect_uri":"http://localhost:3000/auth/line/callback"}`, nil)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "access.line.me") {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
	c := cookieNamed(w, lineCookie)
	if c == nil || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteLaxMode || c.MaxAge != 600 {
		t.Fatalf("line cookie = %+v", c)
	}
	state, nonce, redirect, ok := parseLineCookie(c.Value)
	if !ok || state != "st" || nonce != "no" || redirect != "http://localhost:3000/auth/line/callback" {
		t.Errorf("cookie holds %q %q %q %v", state, nonce, redirect, ok)
	}
}

func TestLineStartRejectsForeignRedirects(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	for _, uri := range []string{
		"https://evil.example/auth/line/callback",
		"http://localhost:3000/other",
		"http://localhost:3000/auth/line/callback?next=https://evil.example",
		"http://user@localhost:3000/auth/line/callback",
		"",
	} {
		w := send(r, http.MethodPost, "/v1/auth/line/start", `{"redirect_uri":"`+uri+`"}`, nil)
		if w.Code != http.StatusBadRequest || cookieNamed(w, lineCookie) != nil {
			t.Errorf("%q: got %d, cookie set = %v", uri, w.Code, cookieNamed(w, lineCookie) != nil)
		}
	}
	w := send(newAuthRouter(&fakeAuth{noProviders: true}), http.MethodPost, "/v1/auth/line/start",
		`{"redirect_uri":"http://localhost:3000/auth/line/callback"}`, nil)
	if w.Code != http.StatusNotFound || decodeError(t, w).Code != CodeProviderDisabled {
		t.Errorf("disabled: got %d %s", w.Code, w.Body)
	}
}

func lineCookieHeader(state string) http.Header {
	v := state + "~no~" + base64.RawURLEncoding.EncodeToString([]byte("http://localhost:3000/auth/line/callback"))
	return http.Header{"Cookie": {lineCookie + "=" + v}}
}

func TestLineCallbackIssuesSession(t *testing.T) {
	f := &fakeAuth{}
	w := send(newAuthRouter(f), http.MethodPost, "/v1/auth/line", `{"code":"lc","state":"st"}`, lineCookieHeader("st"))
	if w.Code != http.StatusOK {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
	if c := refreshCookieOf(t, w); c.Value != "r1" || c.SameSite != http.SameSiteStrictMode || !c.HttpOnly {
		t.Errorf("refresh cookie = %+v", c)
	}
	if c := cookieNamed(w, lineCookie); c == nil || c.MaxAge >= 0 {
		t.Errorf("line cookie should be cleared: %+v", c)
	}
	if f.lineNonce != "no" || f.lineRedirect != "http://localhost:3000/auth/line/callback" {
		t.Errorf("service got nonce %q redirect %q", f.lineNonce, f.lineRedirect)
	}
}

func TestLineCallbackRejects(t *testing.T) {
	cases := []struct {
		name   string
		body   string
		header http.Header
		status int
		code   string
	}{
		{"no cookie", `{"code":"lc","state":"st"}`, nil, http.StatusBadRequest, CodeInvalidLineLogin},
		{"state mismatch (CSRF)", `{"code":"lc","state":"attacker"}`, lineCookieHeader("st"), http.StatusBadRequest, CodeInvalidLineLogin},
		{"bad code", `{"code":"zz","state":"st"}`, lineCookieHeader("st"), http.StatusUnauthorized, CodeInvalidLineLogin},
		{"missing fields", `{"code":"lc"}`, lineCookieHeader("st"), http.StatusBadRequest, CodeInvalidRequest},
	}
	for _, tc := range cases {
		w := send(newAuthRouter(&fakeAuth{}), http.MethodPost, "/v1/auth/line", tc.body, tc.header)
		if w.Code != tc.status || decodeError(t, w).Code != tc.code {
			t.Errorf("%s: got %d %s", tc.name, w.Code, w.Body)
		}
		if cookieNamed(w, refreshCookie) != nil {
			t.Errorf("%s: must not start a session", tc.name)
		}
	}
}

func TestMeIncludesPictureAndProviders(t *testing.T) {
	w := send(newAuthRouter(&fakeAuth{}), http.MethodGet, "/v1/me", "", http.Header{"Authorization": {"Bearer a1"}})
	var u map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &u); err != nil {
		t.Fatal(err)
	}
	if u["picture_url"] != "https://lh3.googleusercontent.com/a/x" {
		t.Errorf("picture_url = %v", u["picture_url"])
	}
	if p, _ := u["providers"].([]any); len(p) != 1 || p[0] != "google" {
		t.Errorf("providers = %v", u["providers"])
	}
}

func TestPatchMeDisplayName(t *testing.T) {
	r := newAuthRouter(&fakeAuth{})
	bearer := http.Header{"Authorization": {"Bearer a1"}}
	w := send(r, http.MethodPatch, "/v1/me", `{"display_name":"  ต้น  "}`, bearer)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"display_name":"ต้น"`) {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
	cases := []struct {
		body   string
		status int
	}{
		{`{"display_name":"   "}`, http.StatusUnprocessableEntity},
		{`{"display_name":"` + strings.Repeat("ก", 51) + `"}`, http.StatusUnprocessableEntity},
		{`{}`, http.StatusBadRequest},
		{`nope`, http.StatusBadRequest},
	}
	for _, tc := range cases {
		if w := send(r, http.MethodPatch, "/v1/me", tc.body, bearer); w.Code != tc.status {
			t.Errorf("%.30s: status %d, want %d", tc.body, w.Code, tc.status)
		}
	}
	if w := send(r, http.MethodPatch, "/v1/me", `{"display_name":"x"}`, nil); w.Code != http.StatusUnauthorized {
		t.Errorf("no token: status %d", w.Code)
	}
}
