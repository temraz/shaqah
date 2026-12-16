package app

import (
	"context"
	"log/slog"
	"time"
)

// RunReminders sends the daily reminders: rent due in 3 days, rent that just became late, and leases ending in 60 days.
// Each is sent once (reminder_log); it runs at start and every 6 hours.
func (s *Server) RunReminders(ctx context.Context) {
	if !s.cfg.RemindersOn {
		return
	}
	for {
		s.remindOnce(ctx)
		select {
		case <-ctx.Done():
			return
		case <-time.After(6 * time.Hour):
		}
	}
}

// once records key and reports whether it is new (reminder_log_pkey).
func (s *Server) once(ctx context.Context, key string) bool {
	tag, err := s.db.Exec(ctx, `INSERT INTO reminder_log(key) VALUES ($1) ON CONFLICT DO NOTHING`, key)
	return err == nil && tag.RowsAffected() == 1
}

func (s *Server) remindOnce(ctx context.Context) {
	type row struct {
		pid, cid, aid, owner, due string
		tenant                    *string
		tenantName                string
		amount                    int
	}
	// Unpaid payments due in 3 days or that became late (rent_unpaid_due_idx).
	rows, err := s.db.Query(ctx, `SELECT p.id::text, c.id::text, c.apartment_id::text, c.owner_id::text, to_char(p.due_date,'YYYY-MM-DD'), c.tenant_id::text,
		c.tenant_name, p.amount FROM rent_payments p JOIN contracts c ON c.id=p.contract_id
		WHERE c.status='active' AND p.paid_at IS NULL AND p.claim_at IS NULL AND p.due_date IN (current_date + 3, current_date - 1)`)
	if err != nil {
		slog.Error("reminders", "err", err)
		return
	}
	var list []row
	for rows.Next() {
		var x row
		if rows.Scan(&x.pid, &x.cid, &x.aid, &x.owner, &x.due, &x.tenant, &x.tenantName, &x.amount) == nil {
			list = append(list, x)
		}
	}
	rows.Close()
	today := time.Now().Format("2006-01-02")
	for _, x := range list {
		a, err := s.loadApt(ctx, x.aid)
		if err != nil {
			continue
		}
		args := map[string]string{"amount": egp(x.amount), "date": x.due, "month": monthOf(x.due), "tenant": x.tenantName, "apartment": a.title()}
		to := map[string]string{}
		if x.tenant != nil {
			to["tenant"] = *x.tenant
		}
		if x.due > today {
			if s.once(ctx, "due:"+x.pid) {
				s.emit(ctx, Event{Key: EvRentDue, To: to, Args: args, Apt: x.aid, Contract: x.cid})
			}
		} else if s.once(ctx, "late:"+x.pid) {
			to["owner"] = x.owner
			s.emit(ctx, Event{Key: EvRentLate, To: to, Args: args, Apt: x.aid, Contract: x.cid})
		}
	}
	// Leases ending in 60 days (contracts_active_end_idx).
	rows, err = s.db.Query(ctx, `SELECT c.id::text, c.apartment_id::text, c.owner_id::text, c.tenant_id::text,
		to_char((c.start_date + make_interval(months => c.months))::date - 1,'YYYY-MM-DD')
		FROM contracts c WHERE c.status='active' AND (c.start_date + make_interval(months => c.months)) <= current_date + 61`)
	if err != nil {
		slog.Error("reminders", "err", err)
		return
	}
	type lease struct {
		cid, aid, owner, end string
		tenant               *string
	}
	var leases []lease
	for rows.Next() {
		var l lease
		if rows.Scan(&l.cid, &l.aid, &l.owner, &l.tenant, &l.end) == nil {
			leases = append(leases, l)
		}
	}
	rows.Close()
	for _, l := range leases {
		if !s.once(ctx, "lease:"+l.cid) {
			continue
		}
		a, err := s.loadApt(ctx, l.aid)
		if err != nil {
			continue
		}
		to := map[string]string{"owner": l.owner}
		if l.tenant != nil {
			to["tenant"] = *l.tenant
		}
		s.emit(ctx, Event{Key: EvLeaseEnding, To: to, Args: map[string]string{"date": l.end, "apartment": a.title()}, Apt: l.aid, Contract: l.cid})
	}
}
