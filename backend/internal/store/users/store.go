// Package users stores accounts in Postgres: email (compared case-
// sensitively, by design), a bcrypt password hash, and a role.
package users

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const pgUniqueViolation = "23505"

var ErrNotFound = errors.New("user not found")
var ErrAlreadyExists = errors.New("user already exists")

type Role string

const (
	RoleUser  Role = "user"
	RoleAdmin Role = "admin"
)

type User struct {
	ID                 string
	Email              string
	PasswordHash       string
	Role               Role
	ActiveMilliseconds int64
	LastActiveAt       *time.Time
}

type Store struct {
	pool *pgxpool.Pool
}

func New(ctx context.Context, dsn string) (*Store, error) {
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, fmt.Errorf("users: connect: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		return nil, fmt.Errorf("users: ping: %w", err)
	}
	s := &Store{pool: pool}
	if err := s.migrate(ctx); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() {
	s.pool.Close()
}

func (s *Store) migrate(ctx context.Context) error {
	_, err := s.pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS users (
			id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
			email text NOT NULL,
			password_hash text NOT NULL,
			role text NOT NULL DEFAULT 'user',
			created_at timestamptz NOT NULL DEFAULT now()
		);
		-- email is compared case-sensitively by design, so a plain unique
		-- btree index (not a lowercased expression index) is correct here.
		CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (email);
		ALTER TABLE users ADD COLUMN IF NOT EXISTS active_milliseconds bigint NOT NULL DEFAULT 0;
		ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at timestamptz;
	`)
	if err != nil {
		return fmt.Errorf("users: migrate: %w", err)
	}
	return nil
}

// Create inserts a new user with an already-hashed password. Email is
// stored and matched exactly as given.
func (s *Store) Create(ctx context.Context, email, passwordHash string, role Role) (*User, error) {
	var id string
	err := s.pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id`,
		email, passwordHash, role,
	).Scan(&id)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrAlreadyExists
		}
		return nil, fmt.Errorf("users: create: %w", err)
	}
	return &User{ID: id, Email: email, PasswordHash: passwordHash, Role: role}, nil
}

func (s *Store) GetByEmail(ctx context.Context, email string) (*User, error) {
	var u User
	err := s.pool.QueryRow(ctx,
		`SELECT id, email, password_hash, role FROM users WHERE email = $1`, email,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("users: get by email: %w", err)
	}
	return &u, nil
}

func (s *Store) List(ctx context.Context) ([]User, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, email, password_hash, role, active_milliseconds, last_active_at FROM users ORDER BY email`)
	if err != nil {
		return nil, fmt.Errorf("users: list: %w", err)
	}
	defer rows.Close()

	var out []User
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &u.ActiveMilliseconds, &u.LastActiveAt); err != nil {
			return nil, fmt.Errorf("users: scan: %w", err)
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// ProvisionIdentity creates a passwordless user or returns the existing local
// account, preserving its app-managed role and activity.
func (s *Store) ProvisionIdentity(ctx context.Context, email string) (*User, error) {
	var u User
	err := s.pool.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, role) VALUES ($1, '', 'user')
		ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
		RETURNING id, email, password_hash, role`, email,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role)
	if err != nil {
		return nil, fmt.Errorf("users: provision identity: %w", err)
	}
	return &u, nil
}

func (s *Store) RecordActivity(ctx context.Context, email string, milliseconds int64) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE users SET
			active_milliseconds = active_milliseconds + LEAST($2::bigint,
				GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (clock_timestamp() - COALESCE(last_active_at, clock_timestamp()))) * 1000)::bigint)),
			last_active_at = clock_timestamp()
		WHERE email = $1`, email, milliseconds)
	if err != nil {
		return fmt.Errorf("users: record activity: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation
}
