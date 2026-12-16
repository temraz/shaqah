package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
)

type User struct {
	ID      string `json:"id"`
	Email   string `json:"email"`
	Name    string `json:"name"`
	Phone   string `json:"phone"`
	Role    string `json:"role"`
	Blocked bool   `json:"-"`
}

const userCols = `id::text, email, name, phone, role, blocked_at IS NOT NULL`

func scanUser(row pgx.Row) (*User, error) {
	u := &User{}
	return u, row.Scan(&u.ID, &u.Email, &u.Name, &u.Phone, &u.Role, &u.Blocked)
}

// Uses users_pkey.
func (s *Server) loadUser(ctx context.Context, id string) (*User, error) {
	return scanUser(s.db.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE id=$1`, id))
}

// ---------- tokens ----------

type claims struct {
	Purpose string `json:"purpose"` // session | register
	Email   string `json:"email,omitempty"`
	jwt.RegisteredClaims
}

func (s *Server) signToken(subject, purpose, email string, ttl time.Duration) (string, error) {
	c := claims{Purpose: purpose, Email: email, RegisteredClaims: jwt.RegisteredClaims{
		Subject: subject, IssuedAt: jwt.NewNumericDate(time.Now()), ExpiresAt: jwt.NewNumericDate(time.Now().Add(ttl)),
	}}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, c).SignedString([]byte(s.cfg.JWTSecret))
}

func (s *Server) parseToken(token, purpose string) (*claims, error) {
	c := &claims{}
	_, err := jwt.ParseWithClaims(token, c, func(t *jwt.Token) (any, error) { return []byte(s.cfg.JWTSecret), nil },
		jwt.WithValidMethods([]string{"HS256"}))
	if err != nil {
		return nil, err
	}
	if c.Purpose != purpose {
		return nil, errors.New("wrong token purpose")
	}
	return c, nil
}

// ---------- 4-digit email codes ----------

var emailRe = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]{2,}$`)
var phoneRe = regexp.MustCompile(`^1[0125]\d{8}$`) // Egyptian mobile without the leading 0

func hashCode(email, code string) string {
	h := sha256.Sum256([]byte(email + ":" + code))
	return hex.EncodeToString(h[:])
}

func randomCode() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(10_000))
	return fmt.Sprintf("%04d", n.Int64())
}

func normEmail(e string) string { return strings.ToLower(strings.TrimSpace(e)) }

// POST /auth/request-code {email} → emails a 4-digit code (dev mode also returns it).
func (s *Server) requestCode(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email string `json:"email"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	email := normEmail(in.Email)
	if !emailRe.MatchString(email) {
		writeErr(w, errBadRequest("Please enter a valid email address"))
		return
	}
	ctx := r.Context()
	if !s.cfg.DevMode {
		var recent bool // login_codes_pkey
		_ = s.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM login_codes WHERE email=$1 AND created_at > now() - interval '60 seconds')`, email).Scan(&recent)
		if recent {
			writeJSON(w, 429, map[string]string{"error": "rate_limited", "message": "We just sent you a code. Wait a minute before asking for another."})
			return
		}
		if ok, _ := s.emailLimiter.allow(email); !ok {
			writeJSON(w, 429, map[string]string{"error": "rate_limited", "message": "Too many codes. Try again later."})
			return
		}
	}
	code := randomCode()
	if _, err := s.db.Exec(ctx, `
		INSERT INTO login_codes(email, code_hash, expires_at) VALUES ($1, $2, now() + interval '10 minutes')
		ON CONFLICT (email) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at, attempts=0, created_at=now()`,
		email, hashCode(email, code)); err != nil {
		writeErr(w, err)
		return
	}
	_, _ = s.db.Exec(ctx, `DELETE FROM login_codes WHERE expires_at < now() - interval '1 day'`) // login_codes_expires_idx
	subject, text, html := codeEmail(code)
	if err := s.mail.Send(email, subject, text, html); err != nil {
		slog.Warn("send code email failed", "err", err)
	}
	resp := map[string]any{"sent": true}
	if s.cfg.DevMode {
		resp["dev_code"] = code
	}
	writeJSON(w, 200, resp)
}

// POST /auth/verify {email, code} → {token, user} for a known email, {needs_registration, registration_token} for a new one.
func (s *Server) verifyCode(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email string `json:"email"`
		Code  string `json:"code"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	email := normEmail(in.Email)
	ctx := r.Context()
	var stored string
	var expires time.Time
	var attempts int
	err := s.db.QueryRow(ctx, `SELECT code_hash, expires_at, attempts FROM login_codes WHERE email=$1`, email).Scan(&stored, &expires, &attempts)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (time.Now().After(expires) || attempts >= 5)) {
		writeErr(w, apiError{400, "code_expired", "This code has expired. Please request a new one."})
		return
	} else if err != nil {
		writeErr(w, err)
		return
	}
	if subtle.ConstantTimeCompare([]byte(stored), []byte(hashCode(email, digitsOnly(in.Code)))) != 1 {
		_, _ = s.db.Exec(ctx, `UPDATE login_codes SET attempts=attempts+1 WHERE email=$1`, email)
		writeErr(w, apiError{400, "wrong_code", "Wrong code. Check the email and try again."})
		return
	}
	_, _ = s.db.Exec(ctx, `DELETE FROM login_codes WHERE email=$1`, email)
	u, err := scanUser(s.db.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE email=$1`, email)) // users_email_key
	if errors.Is(err, pgx.ErrNoRows) {
		reg, err := s.signToken("", "register", email, 30*time.Minute)
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"needs_registration": true, "registration_token": reg, "email": email})
		return
	} else if err != nil {
		writeErr(w, err)
		return
	}
	if u.Blocked {
		writeErr(w, apiError{403, "blocked", "This account is suspended."})
		return
	}
	s.issueSession(w, u)
}

func (s *Server) issueSession(w http.ResponseWriter, u *User) {
	tok, err := s.signToken(u.ID, "session", "", 30*24*time.Hour)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"token": tok, "user": u})
}

// POST /auth/register {registration_token, name, phone, role, accept_terms}
func (s *Server) register(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token string `json:"registration_token"`
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Role  string `json:"role"`
		Terms bool   `json:"accept_terms"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	c, err := s.parseToken(in.Token, "register")
	if err != nil {
		writeErr(w, apiError{401, "unauthorized", "Your sign-in expired. Please start again."})
		return
	}
	phone := strings.TrimPrefix(digitsOnly(in.Phone), "0")
	switch {
	case len(strings.Fields(in.Name)) < 2:
		writeErr(w, errBadRequest("Write your first and last name"))
		return
	case !phoneRe.MatchString(phone):
		writeErr(w, errBadRequest("Please add a valid mobile number"))
		return
	case in.Role != "owner" && in.Role != "tenant" && in.Role != "broker":
		writeErr(w, errBadRequest("Please choose an account type"))
		return
	case !in.Terms:
		writeErr(w, errBadRequest("Please accept the terms of service and privacy policy"))
		return
	}
	u, err := scanUser(s.db.QueryRow(r.Context(), `
		INSERT INTO users(email, name, phone, role, terms_accepted_at) VALUES ($1,$2,$3,$4,now())
		ON CONFLICT (email) DO NOTHING RETURNING `+userCols, c.Email, strings.TrimSpace(in.Name), "0"+phone, in.Role))
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, errConflict("An account already exists for this email"))
		return
	} else if err != nil {
		writeErr(w, err)
		return
	}
	s.emit(r.Context(), Event{Key: EvWelcome, To: map[string]string{u.Role: u.ID}, Args: map[string]string{"name": firstName(u.Name)}, Link: homeFor(u.Role)})
	s.issueSession(w, u)
}

func homeFor(role string) string {
	return map[string]string{"owner": "/owner", "tenant": "/tenant", "broker": "/broker", "admin": "/admin"}[role]
}

func firstName(n string) string {
	if f := strings.Fields(n); len(f) > 0 {
		return f[0]
	}
	return n
}

func (s *Server) getMe(w http.ResponseWriter, r *http.Request, u *User) { writeJSON(w, 200, u) }

// PATCH /me {name?, phone?}
func (s *Server) updateMe(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct {
		Name  *string `json:"name"`
		Phone *string `json:"phone"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if in.Phone != nil {
		p := strings.TrimPrefix(digitsOnly(*in.Phone), "0")
		if !phoneRe.MatchString(p) {
			writeErr(w, errBadRequest("Please add a valid mobile number"))
			return
		}
		p = "0" + p
		in.Phone = &p
	}
	nu, err := scanUser(s.db.QueryRow(r.Context(), `UPDATE users SET name=COALESCE($2,name), phone=COALESCE($3,phone) WHERE id=$1 RETURNING `+userCols,
		u.ID, in.Name, in.Phone))
	ok(w, nu, err)
}
