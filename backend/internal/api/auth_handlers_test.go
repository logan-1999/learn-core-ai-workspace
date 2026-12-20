package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"learn-core-ai/internal/auth"
	"learn-core-ai/internal/store/users"
)

func TestUsageAccess(t *testing.T) {
	manager := auth.NewManager("test-secret")
	server := NewServer(nil, manager, nil, nil, nil)
	token, _, err := manager.IssueToken("user@example.com", users.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name, method, path, token string
		status                    int
	}{
		{"anonymous metrics", "GET", "/api/admin/users", "", http.StatusUnauthorized},
		{"user metrics", "GET", "/api/admin/users", token, http.StatusForbidden},
		{"anonymous heartbeat", "POST", "/api/activity", "", http.StatusUnauthorized},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(test.method, test.path, nil)
			if test.token != "" {
				request.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: test.token})
			}
			response := httptest.NewRecorder()
			server.Routes().ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("status = %d, want %d", response.Code, test.status)
			}
		})
	}
}

func TestActivityRejectsInvalidDurations(t *testing.T) {
	manager := auth.NewManager("test-secret")
	server := NewServer(nil, manager, nil, nil, nil)
	token, _, err := manager.IssueToken("user@example.com", users.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	for _, body := range []string{`{}`, `{"milliseconds":null}`, `{"milliseconds":-1}`, `{"milliseconds":30001}`, `{"milliseconds":1.5}`, `invalid`} {
		t.Run(body, func(t *testing.T) {
			request := httptest.NewRequest("POST", "/api/activity", strings.NewReader(body))
			request.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: token})
			response := httptest.NewRecorder()
			server.Routes().ServeHTTP(response, request)
			if response.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400", response.Code)
			}
		})
	}
}

func TestActivityPersistence(t *testing.T) {
	dsn := os.Getenv("USAGE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("USAGE_TEST_DATABASE_URL must point to a disposable PostgreSQL database")
	}
	ctx := context.Background()
	store, err := users.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	email := "usage-test@example.com"
	if _, err := store.Create(ctx, email, "unused", users.RoleUser); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, `DELETE FROM users WHERE email = $1`, email)
	manager := auth.NewManager("test-secret")
	server := NewServer(nil, manager, store, nil, nil)
	userToken, _, err := manager.IssueToken(email, users.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest("POST", "/api/activity", strings.NewReader(`{"milliseconds":0,"email":"someone-else@example.com"}`))
	request.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: userToken})
	response := httptest.NewRecorder()
	server.Routes().ServeHTTP(response, request)
	if response.Code != http.StatusNoContent {
		t.Fatalf("heartbeat status = %d: %s", response.Code, response.Body.String())
	}
	if _, err := pool.Exec(ctx, `UPDATE users SET last_active_at = clock_timestamp() - interval '15 seconds' WHERE email = $1`, email); err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	var group sync.WaitGroup
	for range 2 {
		group.Go(func() {
			if err := store.RecordActivity(ctx, email, 15000); err != nil {
				t.Error(err)
			}
		})
	}
	group.Wait()
	maximum := int64(15000) + time.Since(started).Milliseconds() + 10
	adminToken, _, err := manager.IssueToken("admin@example.com", users.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	request = httptest.NewRequest("GET", "/api/admin/users", nil)
	request.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: adminToken})
	response = httptest.NewRecorder()
	server.Routes().ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("admin status = %d: %s", response.Code, response.Body.String())
	}
	var rows []struct {
		Email              string     `json:"email"`
		ActiveMilliseconds int64      `json:"activeMilliseconds"`
		LastActiveAt       *time.Time `json:"lastActiveAt"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &rows); err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.Email == email {
			if row.ActiveMilliseconds < 15000 || row.ActiveMilliseconds > maximum || row.LastActiveAt == nil {
				t.Fatalf("unexpected metrics: %+v; maximum = %d", row, maximum)
			}
			return
		}
	}
	t.Fatal("user missing from admin metrics")
}
