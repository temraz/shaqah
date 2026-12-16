package app

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// limiter allows [max] requests per key in a sliding [window]. In-memory: fine for one API server.
type limiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	hits   map[string][]time.Time
	now    func() time.Time
}

func newLimiter(max int, window time.Duration) *limiter {
	return &limiter{max: max, window: window, hits: map[string][]time.Time{}, now: time.Now}
}

// allow records a request for [key]; false (and how long to wait) once the limit is reached.
func (l *limiter) allow(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	cut := now.Add(-l.window)
	h := l.hits[key]
	i := 0
	for i < len(h) && !h[i].After(cut) {
		i++
	}
	h = h[i:]
	if len(h) >= l.max {
		l.hits[key] = h
		return false, h[0].Add(l.window).Sub(now)
	}
	l.hits[key] = append(h, now)
	if len(l.hits) > 50_000 { // forget idle keys so memory stays bounded
		for k, v := range l.hits {
			if len(v) == 0 || !v[len(v)-1].After(cut) {
				delete(l.hits, k)
			}
		}
	}
	return true, 0
}

// clientIP is the caller's address. Behind the production proxy (TRUST_PROXY=true) it's the last
// X-Forwarded-For entry, the one the proxy added; the earlier ones are whatever the client sent.
func (s *Server) clientIP(r *http.Request) string {
	if f := r.Header.Get("X-Forwarded-For"); f != "" && s.cfg.TrustProxy {
		parts := strings.Split(f, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (s *Server) limited(l *limiter, h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// Off in dev mode: the smoke test and the app's quick account switch sign in many times a minute.
		if s.cfg.DevMode {
			h(w, r)
			return
		}
		if ok, wait := l.allow(s.clientIP(r)); !ok {
			tooMany(w, wait)
			return
		}
		h(w, r)
	}
}

func tooMany(w http.ResponseWriter, wait time.Duration) {
	mins := int(wait.Minutes()) + 1
	w.Header().Set("Retry-After", itoa(int(wait.Seconds())+1))
	msg := "Too many tries. Please wait a minute and try again."
	if mins > 1 {
		msg = "Too many tries. Please wait " + itoa(mins) + " minutes and try again."
	}
	writeJSON(w, 429, map[string]string{"error": "rate_limited", "message": msg})
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
