package api

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"learn-core-ai/internal/auth"
	"learn-core-ai/internal/store/users"
)

type ctxKey int

const ctxKeyClaims ctxKey = iota

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *Server) handleAuthConfig(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]bool{"allowSignup": s.allowSignup})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req credentials
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || req.Password == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "email and password are required"})
		return
	}

	user, err := s.users.GetByEmail(r.Context(), email)
	if err != nil && !errors.Is(err, users.ErrNotFound) {
		log.Printf("login: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not log in"})
		return
	}
	if err != nil || user.PasswordHash == "" || !auth.CheckPassword(user.PasswordHash, req.Password) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "incorrect email or password"})
		return
	}

	if !s.startSession(w, user.Email, user.Role) {
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"email": user.Email, "role": string(user.Role)})
}

func (s *Server) handleSignup(w http.ResponseWriter, r *http.Request) {
	if !s.allowSignup {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "sign-up is disabled"})
		return
	}
	var req credentials
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if len(email) < 2 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "please enter a valid email or username"})
		return
	}
	if len(req.Password) < 6 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "password must be at least 6 characters"})
		return
	}

	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		log.Printf("signup hash: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not create account"})
		return
	}
	user, err := s.users.Create(r.Context(), email, hash, users.RoleUser)
	if err != nil {
		if errors.Is(err, users.ErrAlreadyExists) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "an account with that email or username already exists"})
			return
		}
		log.Printf("signup create: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not create account"})
		return
	}

	if !s.startSession(w, user.Email, user.Role) {
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"email": user.Email, "role": string(user.Role)})
}

func (s *Server) handleLogout(w http.ResponseWriter, _ *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     auth.SessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	claims := claimsFromContext(r.Context())
	writeJSON(w, http.StatusOK, map[string]string{"email": claims.Email, "role": string(claims.Role)})
}

func (s *Server) startSession(w http.ResponseWriter, email string, role users.Role) bool {
	token, expiresAt, err := s.auth.IssueToken(email, role)
	if err != nil {
		log.Printf("create login session: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not create login session"})
		return false
	}
	http.SetCookie(w, &http.Cookie{
		Name:     auth.SessionCookieName,
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
	return true
}

func claimsFromContext(ctx context.Context) *auth.Claims {
	claims, _ := ctx.Value(ctxKeyClaims).(*auth.Claims)
	return claims
}

// requireAuth rejects the request unless it carries a valid session cookie,
// and makes the parsed claims available to the wrapped handler.
func (s *Server) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(auth.SessionCookieName)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "not authenticated"})
			return
		}
		claims, err := s.auth.Verify(cookie.Value)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "session expired"})
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), ctxKeyClaims, claims)))
	}
}

// requireAdmin implies requireAuth and additionally checks the role claim.
func (s *Server) requireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return s.requireAuth(func(w http.ResponseWriter, r *http.Request) {
		if claimsFromContext(r.Context()).Role != users.RoleAdmin {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "admin only"})
			return
		}
		next(w, r)
	})
}

func (s *Server) handleAdminListUsers(w http.ResponseWriter, r *http.Request) {
	list, err := s.users.List(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list users"})
		return
	}
	out := make([]map[string]any, len(list))
	for i, u := range list {
		out[i] = map[string]any{
			"email": u.Email, "role": string(u.Role),
			"activeMilliseconds": u.ActiveMilliseconds, "lastActiveAt": u.LastActiveAt,
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleActivity(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Milliseconds *int64 `json:"milliseconds"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req); err != nil || req.Milliseconds == nil || *req.Milliseconds < 0 || *req.Milliseconds > 30000 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "milliseconds must be between 0 and 30000"})
		return
	}
	if err := s.users.RecordActivity(r.Context(), claimsFromContext(r.Context()).Email, *req.Milliseconds); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not record activity"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
