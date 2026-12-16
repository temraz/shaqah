// Package app holds the Shaqah HTTP API.
package app

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Server struct {
	cfg                        Config
	db                         *pgxpool.Pool
	mail                       *Mailer
	files                      fileStore
	codeLimiter, verifyLimiter *limiter
	emailLimiter               *limiter
}

func init() {
	for ext, typ := range map[string]string{
		".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic", ".pdf": "application/pdf",
	} {
		_ = mime.AddExtensionType(ext, typ)
	}
}

func NewServer(cfg Config, pool *pgxpool.Pool) *Server {
	if cfg.S3Bucket != "" {
		slog.Info("uploads go to S3", "bucket", cfg.S3Bucket, "region", cfg.S3Region)
	}
	return &Server{cfg: cfg, db: pool, mail: NewMailer(cfg), files: newFileStore(cfg),
		codeLimiter: newLimiter(20, 15*time.Minute), verifyLimiter: newLimiter(60, 15*time.Minute), emailLimiter: newLimiter(5, time.Hour)}
}

// Routes wires every endpoint (Go 1.22+ method + wildcard patterns). One section per screen group.
func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	pub := func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) }
	auth := func(p string, h authed) { mux.HandleFunc(p, s.requireUser(h)) }
	owner := func(p string, h authed) { mux.HandleFunc(p, s.requireUser(h, "owner")) }
	tenant := func(p string, h authed) { mux.HandleFunc(p, s.requireUser(h, "tenant")) }
	broker := func(p string, h authed) { mux.HandleFunc(p, s.requireUser(h, "broker")) }
	admin := func(p string, h authed) { mux.HandleFunc(p, s.requireUser(h, "admin")) }
	ownerOrBroker := func(p string, h authed) { mux.HandleFunc(p, s.requireUser(h, "owner", "broker")) }

	pub("GET /healthz", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	mux.HandleFunc("GET /uploads/", func(w http.ResponseWriter, r *http.Request) {
		if name := uploadName(r.URL.Path); name != "" {
			s.files.Serve(w, r, name)
			return
		}
		http.NotFound(w, r)
	})

	// Sign-in (login / register screens)
	pub("POST /api/v1/auth/request-code", s.limited(s.codeLimiter, s.requestCode))
	pub("POST /api/v1/auth/verify", s.limited(s.verifyLimiter, s.verifyCode))
	pub("POST /api/v1/auth/register", s.limited(s.verifyLimiter, s.register))
	auth("GET /api/v1/me", s.getMe)
	auth("PATCH /api/v1/me", s.updateMe)

	// Public: landing, browse, apartment page, fees
	pub("GET /api/v1/config", s.publicConfig)
	pub("GET /seo/head/{path...}", s.seoHead)
	pub("GET /seo/body/{path...}", s.seoBody)
	pub("GET /sitemap.xml", s.sitemapXML)
	pub("GET /robots.txt", s.robotsTxt)
	pub("GET /api/v1/apartments", s.browseApartments)
	pub("GET /api/v1/apartments/{id}", s.optionalUser(s.getApartment))
	auth("POST /api/v1/uploads", s.upload)

	// Notifications bell (all accounts)
	auth("GET /api/v1/me/notifications", s.myNotifications)
	auth("POST /api/v1/me/notifications/read", s.readNotifications)

	// Tenant: saved, visits, my rental, report a payment
	tenant("GET /api/v1/me/saved", s.mySaved)
	tenant("GET /api/v1/me/saved/ids", s.mySavedIDs)
	tenant("PUT /api/v1/me/saved/{id}", s.saveApartment)
	tenant("DELETE /api/v1/me/saved/{id}", s.unsaveApartment)
	tenant("POST /api/v1/apartments/{id}/visits", s.requestVisit)
	tenant("GET /api/v1/me/visits", s.myVisits)
	tenant("POST /api/v1/visits/{id}/cancel", s.cancelVisit)
	tenant("GET /api/v1/me/rentals", s.myRentals)
	tenant("GET /api/v1/rentals/{id}", s.getRental)
	tenant("POST /api/v1/payments/{id}/claim", s.claimPayment)

	// Owner: dashboard, listing flow, apartment page, contracts, rent
	owner("GET /api/v1/owner/dashboard", s.ownerDashboard)
	owner("GET /api/v1/owner/apartments", s.ownerApartments)
	owner("POST /api/v1/owner/apartments", s.createApartment)
	owner("GET /api/v1/owner/apartments/{id}", s.ownerApartment)
	owner("PUT /api/v1/owner/apartments/{id}", s.updateApartment)
	owner("POST /api/v1/owner/apartments/{id}/publish", s.publishApartment)
	owner("POST /api/v1/owner/apartments/{id}/pause", s.pauseApartment)
	owner("POST /api/v1/owner/contracts", s.createContract)
	owner("POST /api/v1/contracts/{id}/approve", s.approveContract)
	owner("POST /api/v1/contracts/{id}/end", s.endContract)
	owner("POST /api/v1/payments/{id}/mark-paid", s.markPaid)
	owner("POST /api/v1/payments/{id}/unmark", s.unmarkPaid)
	owner("POST /api/v1/payments/{id}/approve", s.approveClaim)
	owner("POST /api/v1/payments/{id}/reject", s.rejectClaim)

	// Contracts shared by owner and broker (builder), readable by the tenant too
	auth("GET /api/v1/contracts/{id}", s.getContract)
	ownerOrBroker("PUT /api/v1/contracts/{id}", s.updateContract)
	ownerOrBroker("PUT /api/v1/contracts/{id}/checkin", s.putCheckin)
	ownerOrBroker("PUT /api/v1/contracts/{id}/signed", s.putSigned)

	// Broker: apartments, attention, board, deals, contract drafts
	broker("GET /api/v1/broker/apartments", s.brokerApartments)
	broker("GET /api/v1/broker/attention", s.brokerAttention)
	broker("GET /api/v1/broker/apartments/{id}", s.brokerApartment)
	broker("POST /api/v1/visits/{id}/take-over", s.takeOverVisit)
	broker("PATCH /api/v1/visits/{id}", s.rescheduleVisit)
	broker("GET /api/v1/opportunities/{id}", s.getOpportunity)
	broker("PATCH /api/v1/opportunities/{id}", s.updateOpportunity)
	broker("POST /api/v1/opportunities/{id}/notes", s.addOpportunityNote)
	broker("POST /api/v1/opportunities/{id}/lost", s.markLost)
	broker("POST /api/v1/opportunities/{id}/win", s.winDeal)
	broker("POST /api/v1/opportunities/{id}/contract", s.draftContract)
	broker("POST /api/v1/contracts/{id}/send", s.sendContract)
	broker("DELETE /api/v1/contracts/{id}", s.deleteDraft)

	// Admin: brokers & apartments, settings, email notification center
	admin("GET /api/v1/admin/overview", s.adminOverview)
	admin("GET /api/v1/admin/dashboard", s.adminDashboard)
	admin("GET /api/v1/admin/apartments", s.adminApartments)
	admin("POST /api/v1/admin/apartments/{id}/assign", s.assignBroker)
	admin("GET /api/v1/admin/brokers", s.adminBrokers)
	admin("GET /api/v1/admin/settings", s.getSettings)
	admin("PUT /api/v1/admin/settings", s.putSettings)
	admin("GET /api/v1/admin/email-rules", s.getEmailRules)
	admin("PUT /api/v1/admin/email-rules", s.putEmailRules)
	admin("GET /api/v1/admin/email-log", s.emailLog)
	admin("POST /api/v1/admin/email-test", s.emailTest)

	return logRequests(cors(mux))
}

// ---------- helpers ----------

type apiError struct {
	Status  int
	Code    string
	Message string
}

func (e apiError) Error() string { return e.Message }

func errBadRequest(msg string) error { return apiError{400, "bad_request", msg} }
func errNotFound() error             { return apiError{404, "not_found", "Not found"} }
func errForbidden() error            { return apiError{403, "forbidden", "Not allowed"} }
func errConflict(msg string) error   { return apiError{409, "conflict", msg} }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, err error) {
	var ae apiError
	switch {
	case errors.As(err, &ae):
		writeJSON(w, ae.Status, map[string]string{"error": ae.Code, "message": ae.Message})
	case errors.Is(err, pgx.ErrNoRows):
		writeJSON(w, 404, map[string]string{"error": "not_found", "message": "Not found"})
	default:
		slog.Error("request failed", "err", err)
		writeJSON(w, 500, map[string]string{"error": "server_error", "message": "Something went wrong"})
	}
}

func readJSON(r *http.Request, v any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 2<<20))
	if err := dec.Decode(v); err != nil {
		return errBadRequest("Invalid JSON body")
	}
	return nil
}

// ok writes a JSON response, or the error.
func ok(w http.ResponseWriter, v any, err error) {
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 200, v)
}

type authed func(w http.ResponseWriter, r *http.Request, u *User)

func (s *Server) userFromRequest(r *http.Request) (*User, error) {
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	c, err := s.parseToken(token, "session")
	if err != nil {
		return nil, err
	}
	return s.loadUser(r.Context(), c.Subject)
}

func (s *Server) requireUser(h authed, roles ...string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, err := s.userFromRequest(r)
		if err != nil {
			writeJSON(w, 401, map[string]string{"error": "unauthorized", "message": "Please sign in"})
			return
		}
		if u.Blocked {
			writeErr(w, apiError{403, "blocked", "This account is suspended."})
			return
		}
		if len(roles) > 0 {
			allowed := false
			for _, role := range roles {
				allowed = allowed || u.Role == role
			}
			if !allowed {
				writeErr(w, errForbidden())
				return
			}
		}
		h(w, r, u)
	}
}

// optionalUser passes the signed-in user when there is one, nil otherwise.
func (s *Server) optionalUser(h authed) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, _ := s.userFromRequest(r)
		h(w, r, u)
	}
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) { s.status = code; s.ResponseWriter.WriteHeader(code) }

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: 200}
		next.ServeHTTP(rec, r)
		slog.Info("http", "method", r.Method, "path", r.URL.Path, "status", rec.status, "ms", time.Since(start).Milliseconds())
	})
}

// tx runs fn in a transaction.
func (s *Server) tx(ctx context.Context, fn func(pgx.Tx) error) error {
	t, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = t.Rollback(ctx) }()
	if err := fn(t); err != nil {
		return err
	}
	return t.Commit(ctx)
}

func englishDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r >= '٠' && r <= '٩':
			b.WriteRune('0' + (r - '٠'))
		case r >= '۰' && r <= '۹':
			b.WriteRune('0' + (r - '۰'))
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func digitsOnly(s string) string {
	var b strings.Builder
	for _, r := range englishDigits(s) {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// pageOf reads ?limit=&offset= for list screens (lazy loading 20 at a time; at most 100).
func pageOf(r *http.Request) (limit, offset int) {
	limit, _ = strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset, _ = strconv.Atoi(r.URL.Query().Get("offset"))
	return limit, max(offset, 0)
}
