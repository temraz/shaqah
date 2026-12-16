package app

import (
	"context"
	"net/http"
)

type contact struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Phone string `json:"phone"`
}

func (s *Server) contactOf(ctx context.Context, id *string) *contact {
	if id == nil {
		return nil
	}
	u, err := s.loadUser(ctx, *id)
	if err != nil {
		return nil
	}
	return &contact{u.ID, u.Name, u.Phone}
}

// ---------- owner ----------

// GET /owner/dashboard → rent this month, what needs attention, apartments with their phase.
func (s *Server) ownerDashboard(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	out := map[string]any{}
	// Totals over the owner's active leases (contracts_owner_idx → rent_payments unique (contract_id, due_date)).
	var collected, expected, late, year, apts, rented int
	err := s.db.QueryRow(ctx, `SELECT
		COALESCE(sum(p.amount) FILTER (WHERE p.paid_at IS NOT NULL AND date_trunc('month', p.due_date) = date_trunc('month', current_date)), 0),
		COALESCE(sum(p.amount) FILTER (WHERE date_trunc('month', p.due_date) = date_trunc('month', current_date)), 0),
		COALESCE(sum(p.amount) FILTER (WHERE p.paid_at IS NULL AND p.claim_at IS NULL AND p.due_date < current_date), 0),
		COALESCE(sum(p.amount) FILTER (WHERE p.paid_at >= date_trunc('year', current_date)), 0)
		FROM contracts c JOIN rent_payments p ON p.contract_id=c.id WHERE c.owner_id=$1 AND c.status='active'`, u.ID).Scan(&collected, &expected, &late, &year)
	if err != nil {
		writeErr(w, err)
		return
	}
	_ = s.db.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE status='rented') FROM apartments WHERE owner_id=$1`, u.ID).Scan(&apts, &rented)
	out["rent"] = map[string]int{"collected_month": collected, "expected_month": expected, "late": late, "collected_year": year, "apartments": apts, "rented": rented}

	attention := []map[string]any{}
	// Contracts waiting for the owner (contracts_owner_idx).
	rows, err := s.db.Query(ctx, `SELECT c.id::text FROM contracts c WHERE c.owner_id=$1 AND c.status='draft' ORDER BY c.created_at`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	var drafts []string
	for rows.Next() {
		var id string
		_ = rows.Scan(&id)
		drafts = append(drafts, id)
	}
	rows.Close()
	for _, id := range drafts {
		c, err := s.loadContract(ctx, id)
		if err != nil {
			continue
		}
		noInvoice := 0
		for _, i := range c.Inventory {
			if i.InvoiceURL == "" && i.InvoiceName == "" {
				noInvoice++
			}
		}
		attention = append(attention, map[string]any{"kind": "contract", "contract_id": c.ID, "apartment_id": c.ApartmentID, "tenant": c.TenantLabel,
			"rent": c.Rent, "sent": c.SentToOwner, "missing": len(c.missing()), "no_invoice": noInvoice})
	}
	// Payments: proofs to approve, late, due soon (rent_claims_idx, rent_unpaid_due_idx).
	rows, err = s.db.Query(ctx, `SELECT p.id::text, c.id::text, c.apartment_id::text, c.tenant_name, to_char(p.due_date,'YYYY-MM-DD'), p.amount, `+paymentStatusSQL+`
		FROM rent_payments p JOIN contracts c ON c.id=p.contract_id
		WHERE c.owner_id=$1 AND c.status='active' AND p.paid_at IS NULL AND (p.claim_at IS NOT NULL OR p.due_date <= current_date + 10)
		ORDER BY p.due_date`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	for rows.Next() {
		var pid, cid, aid, tenant, due, status string
		var amount int
		if err := rows.Scan(&pid, &cid, &aid, &tenant, &due, &amount, &status); err != nil {
			rows.Close()
			writeErr(w, err)
			return
		}
		kind := map[string]string{"pending": "claim", "late": "late", "due": "due"}[status]
		attention = append(attention, map[string]any{"kind": kind, "payment_id": pid, "contract_id": cid, "apartment_id": aid, "tenant": tenant, "due": due, "amount": amount})
	}
	rows.Close()
	// Leases ending within 60 days (contracts_active_end_idx).
	rows, err = s.db.Query(ctx, `SELECT c.id::text, c.apartment_id::text, c.tenant_name, to_char((c.start_date + make_interval(months => c.months))::date - 1,'YYYY-MM-DD')
		FROM contracts c WHERE c.owner_id=$1 AND c.status='active' AND (c.start_date + make_interval(months => c.months)) <= current_date + 61`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	for rows.Next() {
		var cid, aid, tenant, end string
		_ = rows.Scan(&cid, &aid, &tenant, &end)
		attention = append(attention, map[string]any{"kind": "lease", "contract_id": cid, "apartment_id": aid, "tenant": tenant, "end": end})
	}
	rows.Close()
	// Each item carries its apartment, so the list doesn't depend on which apartments are loaded on the page.
	byID := map[string]*Apartment{}
	for _, it := range attention {
		id := it["apartment_id"].(string)
		if _, ok := byID[id]; !ok {
			if a, err := s.loadApt(ctx, id); err == nil {
				byID[id] = a
			}
		}
		it["apartment"] = byID[id]
	}
	out["attention"] = attention

	// Apartment counts per phase for the filter chips; the list itself is GET /owner/apartments (paged).
	counts := map[string]int{"rented": 0, "contract": 0, "looking": 0, "waiting": 0, "draft": 0}
	crows, err := s.db.Query(ctx, `SELECT `+phaseSQL+`, count(*) FROM apartments a WHERE a.owner_id=$1 GROUP BY 1`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	for crows.Next() {
		var ph string
		var n int
		if crows.Scan(&ph, &n) == nil {
			counts[ph] = n
		}
	}
	crows.Close()
	out["phase_counts"] = counts
	writeJSON(w, 200, out)
}

// GET /owner/apartments/{id} → everything on one page: details, broker, board (names masked), contract draft, lease and payments.
func (s *Server) ownerApartment(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	a, err := s.ownedApt(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	out := map[string]any{"apartment": a, "broker": s.contactOf(ctx, a.BrokerID), "missing": a.missingForPublish()}
	var visits, deals int
	_ = s.db.QueryRow(ctx, `SELECT (SELECT count(*) FROM visits WHERE apartment_id=$1 AND status <> 'cancelled'),
		(SELECT count(*) FROM opportunities WHERE apartment_id=$1 AND stage <> 'Lost')`, a.ID).Scan(&visits, &deals)
	out["stats"] = map[string]int{"views": a.Views, "visits": visits, "deals": deals}
	if out["board"], err = s.board(ctx, a.ID, true); err != nil {
		writeErr(w, err)
		return
	}
	// Contracts of the apartment (contracts_apartment_idx).
	rows, err := s.db.Query(ctx, `SELECT c.id::text, c.status FROM contracts c WHERE c.apartment_id=$1 ORDER BY c.start_date DESC`, a.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	type ref struct{ id, status string }
	var refs []ref
	for rows.Next() {
		var x ref
		_ = rows.Scan(&x.id, &x.status)
		refs = append(refs, x)
	}
	rows.Close()
	past := []*Contract{}
	for _, x := range refs {
		c, err := s.loadContract(ctx, x.id)
		if err != nil {
			continue
		}
		switch x.status {
		case "draft":
			out["draft"] = map[string]any{"contract": c, "missing": c.missing()}
		case "active":
			pays, err := s.payments(ctx, c.ID)
			if err != nil {
				writeErr(w, err)
				return
			}
			out["lease"] = map[string]any{"contract": c, "payments": pays}
		default:
			past = append(past, c)
		}
	}
	out["past"] = past
	writeJSON(w, 200, out)
}

// ---------- broker ----------

// GET /broker/apartments → his apartments with new requests and deals (apartments_broker_idx).
func (s *Server) brokerApartments(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	limit, offset := pageOf(r)
	apts, err := scanApts(s.db.Query(ctx, `SELECT `+aptCols+` FROM apartments a WHERE a.broker_id=$1 ORDER BY a.created_at DESC LIMIT $2 OFFSET $3`, u.ID, limit, offset))
	if err != nil {
		writeErr(w, err)
		return
	}
	out := []map[string]any{}
	for _, a := range apts {
		var requests, deals int
		var owner string
		_ = s.db.QueryRow(ctx, `SELECT (SELECT count(*) FROM visits WHERE apartment_id=$1 AND status='new'),
			(SELECT count(*) FROM opportunities WHERE apartment_id=$1), (SELECT name FROM users WHERE id=$2)`, a.ID, a.OwnerID).Scan(&requests, &deals, &owner)
		out = append(out, map[string]any{"apartment": a, "new_requests": requests, "opportunities": deals, "owner_name": owner})
	}
	writeJSON(w, 200, out)
}

// GET /broker/attention → urgent actions across his apartments, most urgent first.
func (s *Server) brokerAttention(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	out := []map[string]any{}
	// New requests and visits today/tomorrow (visits_apartment_idx via apartments_broker_idx).
	rows, err := s.db.Query(ctx, `SELECT v.id::text, v.apartment_id::text, t.name, t.phone, to_char(v.date,'YYYY-MM-DD'), v.slot, v.note, v.status,
		(current_date - v.created_at::date), (v.date - current_date)
		FROM visits v JOIN apartments a ON a.id=v.apartment_id JOIN users t ON t.id=v.tenant_id
		WHERE a.broker_id=$1 AND (v.status='new' OR (v.status='confirmed' AND v.date BETWEEN current_date AND current_date + 1))
		ORDER BY v.created_at`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	for rows.Next() {
		var vid, aid, name, phone, date, slot, note, status string
		var waited, until int
		if err := rows.Scan(&vid, &aid, &name, &phone, &date, &slot, &note, &status, &waited, &until); err != nil {
			rows.Close()
			writeErr(w, err)
			return
		}
		if status == "new" {
			rank := 1
			if waited >= 2 {
				rank = 0
			}
			out = append(out, map[string]any{"kind": "request", "rank": rank, "visit_id": vid, "apartment_id": aid, "tenant": name, "date": date, "slot": slot, "note": note, "waited_days": waited})
		} else {
			out = append(out, map[string]any{"kind": "visit_soon", "rank": 2, "visit_id": vid, "apartment_id": aid, "tenant": name, "phone": phone, "date": date, "slot": slot, "in_days": until})
		}
	}
	rows.Close()
	// His drafts (contracts_broker_idx).
	rows, err = s.db.Query(ctx, `SELECT c.id::text FROM contracts c WHERE c.broker_id=$1 AND c.status='draft'`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	var ids []string
	for rows.Next() {
		var id string
		_ = rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()
	for _, id := range ids {
		c, err := s.loadContract(ctx, id)
		if err != nil {
			continue
		}
		kind, rank := "contract_to_finish", 3
		if c.SentToOwner {
			kind, rank = "contract_waiting_owner", 5
		}
		owner := s.contactOf(ctx, &c.OwnerID)
		out = append(out, map[string]any{"kind": kind, "rank": rank, "contract_id": c.ID, "apartment_id": c.ApartmentID, "tenant": c.TenantLabel,
			"owner": owner.Name, "missing": len(c.missing())})
	}
	// Deals with no update for 3+ days and no draft (opportunities_broker_idx).
	rows, err = s.db.Query(ctx, `SELECT o.id::text, o.apartment_id::text, t.name, o.stage, (current_date - o.updated_at::date)
		FROM opportunities o JOIN users t ON t.id=o.tenant_id
		WHERE o.broker_id=$1 AND o.stage IN ('Visited','Negotiating') AND o.updated_at < now() - interval '3 days'
		AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.opportunity_id=o.id AND c.status='draft')`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	for rows.Next() {
		var oid, aid, name, stage string
		var idle int
		_ = rows.Scan(&oid, &aid, &name, &stage, &idle)
		out = append(out, map[string]any{"kind": "idle_deal", "rank": 4, "opportunity_id": oid, "apartment_id": aid, "tenant": name, "stage": stage, "idle_days": idle})
	}
	rows.Close()
	// Most urgent first.
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && out[j]["rank"].(int) < out[j-1]["rank"].(int); j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	for _, it := range out {
		if a, err := s.loadApt(ctx, it["apartment_id"].(string)); err == nil {
			it["apartment"] = a
		}
	}
	writeJSON(w, 200, out)
}

// GET /broker/apartments/{id} → compact details, owner, the board and lost deals.
func (s *Server) brokerApartment(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	a, err := s.loadApt(ctx, r.PathValue("id"))
	if err != nil || a.BrokerID == nil || *a.BrokerID != u.ID {
		writeErr(w, errNotFound())
		return
	}
	board, err := s.board(ctx, a.ID, false)
	ok(w, map[string]any{"apartment": a, "owner": s.contactOf(ctx, &a.OwnerID), "board": board}, err)
}

// ---------- tenant ----------

// GET /me/rentals → the tenant's leases and drafts (contracts_tenant_idx).
func (s *Server) myRentals(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	limit, offset := pageOf(r)
	rows, err := s.db.Query(ctx, `SELECT c.id::text FROM contracts c WHERE c.tenant_id=$1 AND c.status <> 'ended'
		ORDER BY (c.status='active') DESC, c.start_date DESC LIMIT $2 OFFSET $3`, u.ID, limit, offset)
	if err != nil {
		writeErr(w, err)
		return
	}
	var ids []string
	for rows.Next() {
		var id string
		_ = rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()
	out := []map[string]any{}
	for _, id := range ids {
		c, err := s.loadContract(ctx, id)
		if err != nil {
			continue
		}
		a, _ := s.loadApt(ctx, c.ApartmentID)
		var late bool
		_ = s.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM rent_payments WHERE contract_id=$1 AND paid_at IS NULL AND claim_at IS NULL AND due_date < current_date)`, id).Scan(&late)
		out = append(out, map[string]any{"contract": c, "apartment": a, "late": late})
	}
	writeJSON(w, 200, out)
}

// GET /rentals/{id} → My rental page: the lease, apartment, contacts and payments timeline.
func (s *Server) getRental(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || c.TenantID == nil || *c.TenantID != u.ID {
		writeErr(w, errNotFound())
		return
	}
	a, err := s.loadApt(ctx, c.ApartmentID)
	if err != nil {
		writeErr(w, err)
		return
	}
	pays, err := s.payments(ctx, c.ID)
	ok(w, map[string]any{"contract": c, "apartment": a, "owner": s.contactOf(ctx, &c.OwnerID), "broker": s.contactOf(ctx, c.BrokerID),
		"payments": pays, "missing": c.missing()}, err)
}

// ---------- notifications ----------

// GET /me/notifications → newest 50 and the unread count (notifications_user_idx, notifications_unread_idx).
func (s *Server) myNotifications(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	limit, offset := pageOf(r)
	rows, err := s.db.Query(ctx, `SELECT id::text, event, title, body, title_ar, body_ar, link, read_at IS NOT NULL, to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS')
		FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, u.ID, limit, offset)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id, ev, t, b, ta, ba, link, at string
		var read bool
		if err := rows.Scan(&id, &ev, &t, &b, &ta, &ba, &link, &read, &at); err != nil {
			writeErr(w, err)
			return
		}
		items = append(items, map[string]any{"id": id, "event": ev, "title": t, "body": b, "title_ar": ta, "body_ar": ba, "link": link, "read": read, "at": at})
	}
	var unread int
	_ = s.db.QueryRow(ctx, `SELECT count(*) FROM notifications WHERE user_id=$1 AND read_at IS NULL`, u.ID).Scan(&unread)
	writeJSON(w, 200, map[string]any{"items": items, "unread": unread})
}

// POST /me/notifications/read {ids?} — no ids marks all as read.
func (s *Server) readNotifications(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct {
		IDs []string `json:"ids"`
	}
	_ = readJSON(r, &in)
	var err error
	if len(in.IDs) == 0 {
		_, err = s.db.Exec(r.Context(), `UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL`, u.ID)
	} else {
		_, err = s.db.Exec(r.Context(), `UPDATE notifications SET read_at=now() WHERE user_id=$1 AND id = ANY($2::uuid[]) AND read_at IS NULL`, u.ID, in.IDs)
	}
	ok(w, map[string]bool{"ok": true}, err)
}

// phaseSQL: where an apartment sits on the owner's home (contracts_apartment indexes).
const phaseSQL = `CASE
	WHEN EXISTS(SELECT 1 FROM contracts c WHERE c.apartment_id=a.id AND c.status='active') THEN 'rented'
	WHEN EXISTS(SELECT 1 FROM contracts c WHERE c.apartment_id=a.id AND c.status='draft') THEN 'contract'
	WHEN a.status = 'listed' THEN 'looking' WHEN a.status = 'awaiting_broker' THEN 'waiting' ELSE 'draft' END`

// GET /owner/apartments?phase=&limit=&offset= → the owner's apartments with their phase, 20 at a time (apartments_owner_idx).
func (s *Server) ownerApartments(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	limit, offset := pageOf(r)
	phase := r.URL.Query().Get("phase")
	rows, err := s.db.Query(ctx, `SELECT `+aptCols+`, `+phaseSQL+` FROM apartments a
		WHERE a.owner_id=$1 AND ($2 = '' OR `+phaseSQL+` = $2) ORDER BY a.created_at DESC LIMIT $3 OFFSET $4`, u.ID, phase, limit, offset)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		a, ph, err := scanAptWith(rows)
		if err != nil {
			writeErr(w, err)
			return
		}
		list = append(list, map[string]any{"apartment": a, "phase": ph})
	}
	writeJSON(w, 200, list)
}
