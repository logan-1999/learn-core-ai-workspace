package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"learn-core-ai/internal/auth"
	"learn-core-ai/internal/store/users"
)

type loginStore struct {
	byEmail map[string]*users.User
	err     error
}

func newLoginStore(initial ...*users.User) *loginStore {
	m := make(map[string]*users.User, len(initial))
	for _, u := range initial {
		m[u.Email] = u
	}
	return &loginStore{byEmail: m}
}

func (s *loginStore) GetByEmail(_ context.Context, email string) (*users.User, error) {
	if s.err != nil {
		return nil, s.err
	}
	u, ok := s.byEmail[email]
	if !ok {
		return nil, users.ErrNotFound
	}
	return u, nil
}

func (s *loginStore) Create(_ context.Context, email, passwordHash string, role users.Role) (*users.User, error) {
	if s.err != nil {
		return nil, s.err
	}
	if _, exists := s.byEmail[email]; exists {
		return nil, users.ErrAlreadyExists
	}
	u := &users.User{Email: email, PasswordHash: passwordHash, Role: role}
	s.byEmail[email] = u
	return u, nil
}

func (s *loginStore) List(context.Context) ([]users.User, error) {
	if s.err != nil {
		return nil, s.err
	}
	out := make([]users.User, 0, len(s.byEmail))
	for _, u := range s.byEmail {
		out = append(out, *u)
	}
	return out, nil
}

func (s *loginStore) RecordActivity(context.Context, string, int64) error {
	return s.err
}

func TestLocalSignupAndLogin(t *testing.T) {
	manager := auth.NewManager("test-secret")
	store := newLoginStore()
	server := NewServer(nil, manager, nil, nil, nil)
	server.users = store

	// Sign up creates a regular user and starts a session.
	req := httptest.NewRequest("POST", "/api/auth/signup", strings.NewReader(`{"email":"Alice@Example.com","password":"password123"}`))
	res := httptest.NewRecorder()
	server.Routes().ServeHTTP(res, req)
	if res.Code != http.StatusCreated {
		t.Fatalf("signup status=%d, body=%s", res.Code, res.Body.String())
	}
	cookies := res.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly {
		t.Fatalf("missing HTTP-only session cookie: %v", cookies)
	}

	// Duplicate signup returns 409.
	req = httptest.NewRequest("POST", "/api/auth/signup", strings.NewReader(`{"email":"alice@example.com","password":"password123"}`))
	res = httptest.NewRecorder()
	server.Routes().ServeHTTP(res, req)
	if res.Code != http.StatusConflict {
		t.Fatalf("duplicate signup status=%d, want 409", res.Code)
	}

	// Logging in with normalized email succeeds.
	req = httptest.NewRequest("POST", "/api/auth/login", strings.NewReader(`{"email":" alice@example.com ","password":"password123"}`))
	res = httptest.NewRecorder()
	server.Routes().ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("login status=%d, body=%s", res.Code, res.Body.String())
	}

	// /api/auth/me works with the session cookie.
	req = httptest.NewRequest("GET", "/api/auth/me", nil)
	req.AddCookie(res.Result().Cookies()[0])
	res = httptest.NewRecorder()
	server.Routes().ServeHTTP(res, req)
	if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"alice@example.com"`) {
		t.Fatalf("me status=%d, body=%s", res.Code, res.Body.String())
	}
}

func TestSignupDisabled(t *testing.T) {
	server := NewServer(nil, auth.NewManager("test-secret"), nil, nil, nil)
	server.users = newLoginStore()
	server.SetAllowSignup(false)

	req := httptest.NewRequest("GET", "/api/auth/config", nil)
	res := httptest.NewRecorder()
	server.Routes().ServeHTTP(res, req)
	var cfg struct {
		AllowSignup bool `json:"allowSignup"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &cfg); err != nil || cfg.AllowSignup {
		t.Fatalf("auth config = %s, err = %v", res.Body.String(), err)
	}

	req = httptest.NewRequest("POST", "/api/auth/signup", strings.NewReader(`{"email":"bob@example.com","password":"password123"}`))
	res = httptest.NewRecorder()
	server.Routes().ServeHTTP(res, req)
	if res.Code != http.StatusForbidden {
		t.Fatalf("disabled signup status=%d, want 403", res.Code)
	}
}

func TestLocalAdminLogin(t *testing.T) {
	hash, err := auth.HashPassword("admin")
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name, body string
		storeErr   error
		wantStatus int
	}{
		{"default admin", `{"email":"admin","password":"admin"}`, nil, http.StatusOK},
		{"wrong password", `{"email":"admin","password":"wrong"}`, nil, http.StatusUnauthorized},
		{"unknown user", `{"email":"nobody@example.com","password":"admin"}`, nil, http.StatusUnauthorized},
		{"database error", `{"email":"admin","password":"admin"}`, errors.New("database offline"), http.StatusInternalServerError},
		{"invalid JSON", `invalid`, nil, http.StatusBadRequest},
	} {
		t.Run(test.name, func(t *testing.T) {
			store := newLoginStore(&users.User{Email: "admin", PasswordHash: hash, Role: users.RoleAdmin})
			store.err = test.storeErr
			server := NewServer(nil, auth.NewManager("test-secret"), nil, nil, nil)
			server.users = store

			req := httptest.NewRequest("POST", "/api/auth/login", strings.NewReader(test.body))
			res := httptest.NewRecorder()
			server.Routes().ServeHTTP(res, req)
			if res.Code != test.wantStatus {
				t.Fatalf("status=%d, want=%d: %s", res.Code, test.wantStatus, res.Body.String())
			}
			if test.wantStatus == http.StatusOK {
				req = httptest.NewRequest("GET", "/api/admin/users", nil)
				req.AddCookie(res.Result().Cookies()[0])
				res = httptest.NewRecorder()
				server.Routes().ServeHTTP(res, req)
				if res.Code != http.StatusOK {
					t.Fatalf("admin panel: status=%d", res.Code)
				}
			} else if len(res.Result().Cookies()) != 0 {
				t.Fatal("failed login issued a cookie")
			}
		})
	}
}
