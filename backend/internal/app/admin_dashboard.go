package app

import (
	"context"
	"net/http"
	"time"
)

// Admin dashboard: headline numbers for a rolling window compared with the window before it,
// a 12-bucket trend (weeks or months), the pipeline, the team and what needs attention now.
// Every count reads a created/won/activated/paid timestamp index (migration 003).

type windowStats struct {
	NewListings   int `json:"new_listings"`
	VisitRequests int `json:"visit_requests"`
	DealsOpened   int `json:"deals_opened"`
	DealsWon      int `json:"deals_won"`
	LeasesSigned  int `json:"leases_signed"`
	Commission    int `json:"commission"`
	RentCollected int `json:"rent_collected"`
	NewOwners     int `json:"new_owners"`
	NewTenants    int `json:"new_tenants"`
}

const windowSQL = `SELECT
	(SELECT count(*) FROM apartments WHERE published_at >= $1 AND published_at < $2),
	(SELECT count(*) FROM visits WHERE created_at >= $1 AND created_at < $2),
	(SELECT count(*) FROM opportunities WHERE created_at >= $1 AND created_at < $2),
	(SELECT count(*) FROM opportunities WHERE won_at >= $1 AND won_at < $2),
	(SELECT count(*) FROM contracts WHERE activated_at >= $1 AND activated_at < $2),
	(SELECT COALESCE(sum((commission_proof->>'amount')::int),0) FROM opportunities WHERE won_at >= $1 AND won_at < $2),
	(SELECT COALESCE(sum(amount),0) FROM rent_payments WHERE paid_at >= $1::date AND paid_at < $2::date),
	(SELECT count(*) FROM users WHERE role='owner' AND created_at >= $1 AND created_at < $2),
	(SELECT count(*) FROM users WHERE role='tenant' AND created_at >= $1 AND created_at < $2)`

func (s *Server) windowStats(ctx context.Context, from, to time.Time) (windowStats, error) {
	var w windowStats
	err := s.db.QueryRow(ctx, windowSQL, from, to).Scan(&w.NewListings, &w.VisitRequests, &w.DealsOpened, &w.DealsWon, &w.LeasesSigned,
		&w.Commission, &w.RentCollected, &w.NewOwners, &w.NewTenants)
	return w, err
}

// GET /admin/dashboard?period=week|month
func (s *Server) adminDashboard(w http.ResponseWriter, r *http.Request, _ *User) {
	ctx := r.Context()
	period := r.URL.Query().Get("period")
	days, unit := 7, "week"
	if period == "month" {
		days, unit = 30, "month"
	}
	now := time.Now()
	start := now.AddDate(0, 0, -days)
	cur, err := s.windowStats(ctx, start, now)
	if err != nil {
		writeErr(w, err)
		return
	}
	prev, err := s.windowStats(ctx, start.AddDate(0, 0, -days), start)
	if err != nil {
		writeErr(w, err)
		return
	}

	// Trend: the last 12 calendar weeks or months, oldest first.
	rows, err := s.db.Query(ctx, `WITH b AS (
		SELECT g AS start, g + ('1 '||$1)::interval AS stop
		FROM generate_series(date_trunc($1, now()) - ('11 '||$1)::interval, date_trunc($1, now()), ('1 '||$1)::interval) g)
		SELECT to_char(b.start,'YYYY-MM-DD'),
			(SELECT count(*) FROM visits v WHERE v.created_at >= b.start AND v.created_at < b.stop),
			(SELECT count(*) FROM opportunities o WHERE o.won_at >= b.start AND o.won_at < b.stop),
			(SELECT count(*) FROM contracts c WHERE c.activated_at >= b.start AND c.activated_at < b.stop),
			(SELECT COALESCE(sum((o.commission_proof->>'amount')::int),0) FROM opportunities o WHERE o.won_at >= b.start AND o.won_at < b.stop),
			(SELECT COALESCE(sum(p.amount),0) FROM rent_payments p WHERE p.paid_at >= b.start::date AND p.paid_at < b.stop::date),
			(SELECT count(*) FROM apartments a WHERE a.published_at >= b.start AND a.published_at < b.stop)
		FROM b ORDER BY b.start`, unit)
	if err != nil {
		writeErr(w, err)
		return
	}
	trend := []map[string]any{}
	for rows.Next() {
		var start string
		var visits, won, leases, commission, rent, listings int
		if err := rows.Scan(&start, &visits, &won, &leases, &commission, &rent, &listings); err != nil {
			rows.Close()
			writeErr(w, err)
			return
		}
		trend = append(trend, map[string]any{"start": start, "visits": visits, "deals_won": won, "leases": leases, "commission": commission, "rent": rent, "listings": listings})
	}
	rows.Close()

	// Right now: portfolio, money at risk and the queue.
	var listed, rented, awaiting, paused, activeLeases, latePayments, lateAmount, claims, draftsWaiting, openDeals, owners, tenants, brokers, avgRent int
	err = s.db.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM apartments WHERE status='listed'), (SELECT count(*) FROM apartments WHERE status='rented'),
		(SELECT count(*) FROM apartments WHERE broker_id IS NULL AND status IN ('listed','rented','paused')), (SELECT count(*) FROM apartments WHERE status='paused'),
		(SELECT count(*) FROM contracts WHERE status='active'),
		(SELECT count(*) FROM rent_payments p JOIN contracts c ON c.id=p.contract_id WHERE c.status='active' AND p.paid_at IS NULL AND p.claim_at IS NULL AND p.due_date < current_date),
		(SELECT COALESCE(sum(p.amount),0) FROM rent_payments p JOIN contracts c ON c.id=p.contract_id WHERE c.status='active' AND p.paid_at IS NULL AND p.claim_at IS NULL AND p.due_date < current_date),
		(SELECT count(*) FROM rent_payments WHERE claim_at IS NOT NULL AND paid_at IS NULL),
		(SELECT count(*) FROM contracts WHERE status='draft' AND sent_to_owner),
		(SELECT count(*) FROM opportunities WHERE stage IN ('Visit scheduled','Visited','Negotiating')),
		(SELECT count(*) FROM users WHERE role='owner'), (SELECT count(*) FROM users WHERE role='tenant'), (SELECT count(*) FROM users WHERE role='broker'),
		(SELECT COALESCE(round(avg(rent)),0)::int FROM apartments WHERE status IN ('listed','rented') AND rent IS NOT NULL)`).Scan(
		&listed, &rented, &awaiting, &paused, &activeLeases, &latePayments, &lateAmount, &claims, &draftsWaiting, &openDeals, &owners, &tenants, &brokers, &avgRent)
	if err != nil {
		writeErr(w, err)
		return
	}
	occupancy := 0.0
	if listed+rented > 0 {
		occupancy = float64(rented) / float64(listed+rented) * 100
	}

	// Pipeline right now, by stage.
	stages := map[string]int{"Visit scheduled": 0, "Visited": 0, "Negotiating": 0, "Won": 0, "Lost": 0}
	srows, err := s.db.Query(ctx, `SELECT stage, count(*) FROM opportunities GROUP BY stage`)
	if err == nil {
		for srows.Next() {
			var st string
			var n int
			if srows.Scan(&st, &n) == nil {
				stages[st] = n
			}
		}
		srows.Close()
	}
	var newRequests int
	_ = s.db.QueryRow(ctx, `SELECT count(*) FROM visits WHERE status='new'`).Scan(&newRequests)

	// Team: property managers in the window.
	trows, err := s.db.Query(ctx, `SELECT u.name,
		(SELECT count(*) FROM apartments a WHERE a.broker_id=u.id AND a.status IN ('listed','rented')),
		(SELECT count(*) FROM opportunities o WHERE o.broker_id=u.id AND o.stage IN ('Visit scheduled','Visited','Negotiating')),
		(SELECT count(*) FROM opportunities o WHERE o.broker_id=u.id AND o.won_at >= $1),
		(SELECT COALESCE(sum((o.commission_proof->>'amount')::int),0) FROM opportunities o WHERE o.broker_id=u.id AND o.won_at >= $1)
		FROM users u WHERE u.role='broker' ORDER BY 5 DESC, 4 DESC, u.name LIMIT 10`, start)
	if err != nil {
		writeErr(w, err)
		return
	}
	team := []map[string]any{}
	for trows.Next() {
		var name string
		var apts, open, won, commission int
		if trows.Scan(&name, &apts, &open, &won, &commission) == nil {
			team = append(team, map[string]any{"name": name, "apartments": apts, "open_deals": open, "won": won, "commission": commission})
		}
	}
	trows.Close()

	// Areas: where the listings are and what they rent for.
	arows, err := s.db.Query(ctx, `SELECT area_name, count(*), COALESCE(round(avg(rent)),0)::int, count(*) FILTER (WHERE status='rented')
		FROM apartments WHERE status IN ('listed','rented') AND area_name <> '' GROUP BY area_name ORDER BY 2 DESC LIMIT 6`)
	if err != nil {
		writeErr(w, err)
		return
	}
	areas := []map[string]any{}
	for arows.Next() {
		var area string
		var n, avg, r int
		if arows.Scan(&area, &n, &avg, &r) == nil {
			areas = append(areas, map[string]any{"area": area, "apartments": n, "avg_rent": avg, "rented": r})
		}
	}
	arows.Close()

	writeJSON(w, 200, map[string]any{
		"period": unit, "days": days, "current": cur, "previous": prev, "trend": trend,
		"now": map[string]any{"listed": listed, "rented": rented, "awaiting_broker": awaiting, "paused": paused, "active_leases": activeLeases,
			"occupancy_pct": occupancy, "late_payments": latePayments, "late_amount": lateAmount, "claims_waiting": claims, "drafts_waiting_owner": draftsWaiting,
			"open_deals": openDeals, "new_requests": newRequests, "owners": owners, "tenants": tenants, "brokers": brokers, "avg_rent": avgRent},
		"pipeline": map[string]int{"requests": newRequests, "visit_scheduled": stages["Visit scheduled"], "visited": stages["Visited"],
			"negotiating": stages["Negotiating"], "won": stages["Won"], "lost": stages["Lost"]},
		"team": team, "areas": areas,
	})
}
