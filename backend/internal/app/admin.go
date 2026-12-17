package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
)

// ---------- settings ----------

type Settings struct {
	OwnerPct  float64 `json:"owner_commission_pct"`
	TenantPct float64 `json:"tenant_commission_pct"`
}

// loadSettings reads the commission rates (settings_pkey).
func (s *Server) loadSettings(ctx context.Context) (Settings, error) {
	st := Settings{TenantPct: 2.5}
	rows, err := s.db.Query(ctx, `SELECT key, value FROM settings WHERE key IN ('owner_commission_pct','tenant_commission_pct')`)
	if err != nil {
		return st, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var v []byte
		if err := rows.Scan(&k, &v); err != nil {
			return st, err
		}
		f, _ := strconv.ParseFloat(string(v), 64)
		if k == "owner_commission_pct" {
			st.OwnerPct = f
		} else {
			st.TenantPct = f
		}
	}
	return st, rows.Err()
}

// GET /admin/settings
func (s *Server) getSettings(w http.ResponseWriter, r *http.Request, _ *User) {
	st, err := s.loadSettings(r.Context())
	ok(w, st, err)
}

// PUT /admin/settings {owner_commission_pct, tenant_commission_pct}: stamped on apartments created from now on.
func (s *Server) putSettings(w http.ResponseWriter, r *http.Request, u *User) {
	var in Settings
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if in.OwnerPct < 0 || in.OwnerPct > 20 || in.TenantPct < 0 || in.TenantPct > 20 {
		writeErr(w, errBadRequest("Commission must be between 0% and 20%"))
		return
	}
	ctx := r.Context()
	for k, v := range map[string]float64{"owner_commission_pct": in.OwnerPct, "tenant_commission_pct": in.TenantPct} {
		b, _ := json.Marshal(v)
		if _, err := s.db.Exec(ctx, `INSERT INTO settings(key, value, updated_by, updated_at) VALUES ($1,$2,$3,now())
			ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`, k, b, u.ID); err != nil {
			writeErr(w, err)
			return
		}
	}
	st, err := s.loadSettings(ctx)
	ok(w, st, err)
}

// ---------- email notification center ----------

// GET /admin/email-rules → every event with its recipient roles and whether each gets an email (email_rules_pkey).
func (s *Server) getEmailRules(w http.ResponseWriter, r *http.Request, _ *User) {
	ctx := r.Context()
	rules := map[string]bool{}
	rows, err := s.db.Query(ctx, `SELECT event, role, enabled FROM email_rules`)
	if err != nil {
		writeErr(w, err)
		return
	}
	for rows.Next() {
		var e, role string
		var on bool
		_ = rows.Scan(&e, &role, &on)
		rules[e+"/"+role] = on
	}
	rows.Close()
	out := []map[string]any{}
	for _, e := range catalog {
		roles := map[string]any{}
		for _, role := range []string{"owner", "tenant", "broker", "admin"} {
			if m, ok := e.Msgs[role]; ok {
				roles[role] = map[string]any{"enabled": rules[e.Key+"/"+role], "example": m.TitleEn, "example_ar": m.TitleAr}
			}
		}
		out = append(out, map[string]any{"event": e.Key, "label": e.Label, "label_ar": e.LabelAr, "group": e.Group, "roles": roles})
	}
	writeJSON(w, 200, out)
}

// PUT /admin/email-rules [{event, role, enabled}]
func (s *Server) putEmailRules(w http.ResponseWriter, r *http.Request, _ *User) {
	var in []struct {
		Event   string `json:"event"`
		Role    string `json:"role"`
		Enabled bool   `json:"enabled"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	ctx := r.Context()
	for _, x := range in {
		if def := eventDef(x.Event); def == nil || def.Msgs[x.Role] == (msg{}) {
			writeErr(w, errBadRequest("Unknown event or role: "+x.Event+"/"+x.Role))
			return
		}
		if _, err := s.db.Exec(ctx, `UPDATE email_rules SET enabled=$3, updated_at=now() WHERE event=$1 AND role=$2`, x.Event, x.Role, x.Enabled); err != nil {
			writeErr(w, err)
			return
		}
	}
	s.getEmailRules(w, r, nil)
}

// GET /admin/email-log?event= → the latest 100 emails (email_log_new_idx / email_log_event_idx).
func (s *Server) emailLog(w http.ResponseWriter, r *http.Request, _ *User) {
	q, args := `SELECT event, to_email, subject, status, error, to_char(created_at,'YYYY-MM-DD HH24:MI') FROM email_log`, []any{}
	if e := r.URL.Query().Get("event"); e != "" {
		q, args = q+` WHERE event=$1`, append(args, e)
	}
	limit, offset := pageOf(r)
	rows, err := s.db.Query(r.Context(), q+fmt.Sprintf(` ORDER BY created_at DESC LIMIT %d OFFSET %d`, limit, offset), args...)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	out := []map[string]string{}
	for rows.Next() {
		var e, to, subj, status, errText, at string
		_ = rows.Scan(&e, &to, &subj, &status, &errText, &at)
		out = append(out, map[string]string{"event": e, "to": to, "subject": subj, "status": status, "error": errText, "at": at})
	}
	writeJSON(w, 200, out)
}

// POST /admin/email-test {event?}: sends the admin a sample of an event's email.
func (s *Server) emailTest(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Event string }
	_ = readJSON(r, &in)
	def := eventDef(in.Event)
	if def == nil {
		def = eventDef(EvContractSent)
	}
	var m msg
	for _, v := range def.Msgs {
		m = v
		break
	}
	args := map[string]string{"name": firstName(u.Name), "tenant": "Sara Hassan", "apartment": "3-bedroom apartment · New Cairo", "owner": "Ahmed Mansour",
		"broker": "Karim Fawzy", "when": "Thursday · Evening", "stage": "Negotiating", "reason": "Budget", "month": "January 2027", "amount": egp(22000),
		"note": "The transfer didn't arrive yet.", "date": "2027-01-01", "start": "2027-01-01"}
	s.sendLogged(def.Key+" (test)", u.Email, fillAr(m.TitleAr, args), fillAr(m.BodyAr, args), fill(m.TitleEn, args), fill(m.BodyEn, args), s.cfg.PublicURL)
	writeJSON(w, 200, map[string]string{"sent_to": u.Email})
}

// ---------- brokers & apartments ----------

// GET /admin/overview
func (s *Server) adminOverview(w http.ResponseWriter, r *http.Request, _ *User) {
	var waiting, listed, rented, brokers, owners, tenants, active int
	err := s.db.QueryRow(r.Context(), `SELECT
		(SELECT count(*) FROM apartments WHERE broker_id IS NULL AND status IN ('listed','rented','paused')), (SELECT count(*) FROM apartments WHERE status='listed'),
		(SELECT count(*) FROM apartments WHERE status='rented'), (SELECT count(*) FROM users WHERE role='broker'),
		(SELECT count(*) FROM users WHERE role='owner'), (SELECT count(*) FROM users WHERE role='tenant'),
		(SELECT count(*) FROM contracts WHERE status='active')`).Scan(&waiting, &listed, &rented, &brokers, &owners, &tenants, &active)
	var ownerFees, tenantFees int
	_ = s.db.QueryRow(r.Context(), `SELECT COALESCE(sum(owner_commission),0), COALESCE(sum(tenant_commission),0) FROM contracts WHERE status <> 'draft'`).Scan(&ownerFees, &tenantFees)
	ok(w, map[string]int{"waiting": waiting, "listed": listed, "rented": rented, "brokers": brokers, "owners": owners, "tenants": tenants,
		"active_leases": active, "owner_commission_total": ownerFees, "tenant_commission_total": tenantFees}, err)
}

// GET /admin/apartments?status= (apartments_status_idx)
func (s *Server) adminApartments(w http.ResponseWriter, r *http.Request, _ *User) {
	q, args := `SELECT `+aptCols+`, o.name, b.name FROM apartments a JOIN users o ON o.id=a.owner_id LEFT JOIN users b ON b.id=a.broker_id WHERE a.status <> 'draft'`, []any{}
	if st := r.URL.Query().Get("status"); st != "" {
		q, args = q+` AND a.status=$1`, append(args, st)
	}
	// ?unassigned=1: published apartments with no property manager yet (apartments_unassigned_idx).
	if r.URL.Query().Get("unassigned") == "1" {
		q += ` AND a.broker_id IS NULL`
	}
	limit, offset := pageOf(r)
	rows, err := s.db.Query(r.Context(), q+fmt.Sprintf(` ORDER BY a.created_at DESC LIMIT %d OFFSET %d`, limit, offset), args...)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		a := &Apartment{}
		var owner string
		var broker *string
		if err := rows.Scan(&a.ID, &a.OwnerID, &a.BrokerID, &a.Status, &a.UnitType, &a.AreaName, &a.AreaShort, &a.AddressKind, &a.Address,
			&a.Lat, &a.Lng, &a.Sqm, &a.Floor, &a.Beds, &a.Baths, &a.Receptions, &a.Balconies, &a.Furnishing, &a.Kitchen, &a.Amenities, &a.Rent,
			&a.DepositMonths, &a.MinContract, &a.PayEvery, &a.AvailableFrom, &a.Suits, &a.Pets, &a.Description, &a.Photos, &a.Views, &a.CreatedAt, &a.OwnerCommissionPct, &a.TenantCommissionPct,
			&owner, &broker); err != nil {
			writeErr(w, err)
			return
		}
		out = append(out, map[string]any{"apartment": a, "owner_name": owner, "broker_name": broker})
	}
	writeJSON(w, 200, out)
}

// POST /admin/apartments/{id}/assign {broker_id}: a waiting apartment becomes listed.
func (s *Server) assignBroker(w http.ResponseWriter, r *http.Request, _ *User) {
	var in struct {
		BrokerID string `json:"broker_id"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	ctx := r.Context()
	b, err := s.loadUser(ctx, in.BrokerID)
	if err != nil || b.Role != "broker" {
		writeErr(w, errBadRequest("Pick a property manager"))
		return
	}
	a, err := s.loadApt(ctx, r.PathValue("id"))
	if err != nil || a.Status == "draft" {
		writeErr(w, errNotFound())
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE apartments SET broker_id=$2, status=CASE WHEN status='awaiting_broker' THEN 'listed' ELSE status END,
		published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1`, a.ID, b.ID); err != nil {
		writeErr(w, err)
		return
	}
	s.emit(ctx, Event{Key: EvBrokerAssigned, To: map[string]string{"owner": a.OwnerID, "broker": b.ID}, Args: map[string]string{"apartment": a.title(), "broker": b.Name},
		Apt: a.ID})
	a, err = s.loadApt(ctx, a.ID)
	ok(w, a, err)
}

// GET /admin/brokers → brokers with their load (users_role_idx, apartments_broker_idx, opportunities_broker_idx).
func (s *Server) adminBrokers(w http.ResponseWriter, r *http.Request, _ *User) {
	rows, err := s.db.Query(r.Context(), `SELECT u.id::text, u.name, u.phone, u.email,
		(SELECT count(*) FROM apartments a WHERE a.broker_id=u.id), (SELECT count(*) FROM opportunities o WHERE o.broker_id=u.id),
		(SELECT count(*) FROM opportunities o WHERE o.broker_id=u.id AND o.stage='Won')
		FROM users u WHERE u.role='broker' ORDER BY u.name `+brokerPage(r))
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, name, phone, email string
		var apts, deals, won int
		_ = rows.Scan(&id, &name, &phone, &email, &apts, &deals, &won)
		out = append(out, map[string]any{"id": id, "name": name, "phone": phone, "email": email, "apartments": apts, "opportunities": deals, "won": won})
	}
	writeJSON(w, 200, out)
}

// brokerPage: the brokers tab loads 20 at a time; the assign dropdown asks for ?all=1.
func brokerPage(r *http.Request) string {
	if r.URL.Query().Get("all") == "1" {
		return ""
	}
	limit, offset := pageOf(r)
	return fmt.Sprintf("LIMIT %d OFFSET %d", limit, offset)
}
