package app

import (
	"context"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// ---------- visits ----------

type Visit struct {
	ID            string  `json:"id"`
	ApartmentID   string  `json:"apartment_id"`
	TenantID      string  `json:"tenant_id"`
	Date          string  `json:"date"`
	Slot          string  `json:"slot"`
	Note          string  `json:"note"`
	Status        string  `json:"status"`
	CreatedAt     string  `json:"created_at"`
	OpportunityID *string `json:"opportunity_id"`
}

const visitCols = `v.id::text, v.apartment_id::text, v.tenant_id::text, to_char(v.date,'YYYY-MM-DD'), v.slot, v.note, v.status,
	to_char(v.created_at,'YYYY-MM-DD'), (SELECT o.id::text FROM opportunities o WHERE o.visit_id=v.id)`

func scanVisit(row pgx.Row) (*Visit, error) {
	v := &Visit{}
	return v, row.Scan(&v.ID, &v.ApartmentID, &v.TenantID, &v.Date, &v.Slot, &v.Note, &v.Status, &v.CreatedAt, &v.OpportunityID)
}

var slots = map[string]string{"Morning": "10 AM – 1 PM", "Afternoon": "1 PM – 5 PM", "Evening": "5 PM – 9 PM"}

func validDate(d string, future bool) error {
	t, err := time.Parse("2006-01-02", d)
	if err != nil {
		return errBadRequest("Pick a day")
	}
	if future && t.Before(time.Now().Truncate(24*time.Hour)) {
		return errBadRequest("Pick a day from today on")
	}
	return nil
}

// POST /apartments/{id}/visits {date, slot, note} (tenant)
func (s *Server) requestVisit(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Date, Slot, Note string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if err := validDate(in.Date, true); err != nil {
		writeErr(w, err)
		return
	}
	if slots[in.Slot] == "" {
		writeErr(w, errBadRequest("Pick a time"))
		return
	}
	ctx := r.Context()
	a, err := s.loadApt(ctx, r.PathValue("id"))
	if err != nil || a.Status != "listed" {
		writeErr(w, errConflict("This apartment is not available right now."))
		return
	}
	v, err := scanVisit(s.db.QueryRow(ctx, `WITH v AS (INSERT INTO visits(apartment_id, tenant_id, date, slot, note) VALUES ($1,$2,$3,$4,$5)
		ON CONFLICT DO NOTHING RETURNING *) SELECT `+visitCols+` FROM v`, a.ID, u.ID, in.Date, in.Slot, strings.TrimSpace(in.Note)))
	if err == pgx.ErrNoRows {
		writeErr(w, errConflict("You already asked to visit this apartment."))
		return
	} else if err != nil {
		writeErr(w, err)
		return
	}
	when := in.Date + " · " + in.Slot
	to := map[string]string{"owner": a.OwnerID}
	if a.BrokerID != nil {
		to["broker"] = *a.BrokerID
	} else {
		to["admin"] = "*" // nobody to take the request yet: the admins assign a property manager
	}
	s.emit(ctx, Event{Key: EvVisitRequested, To: to, Args: map[string]string{"tenant": u.Name, "apartment": a.title(), "when": when}, Apt: a.ID})
	writeJSON(w, 201, v)
}

// GET /me/visits (tenant) — visits_tenant_idx
func (s *Server) myVisits(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	limit, offset := pageOf(r)
	rows, err := s.db.Query(ctx, `SELECT `+visitCols+`, `+aptCols+`, b.name, CASE WHEN v.status='confirmed' THEN b.phone ELSE '' END
		FROM visits v JOIN apartments a ON a.id=v.apartment_id LEFT JOIN users b ON b.id=a.broker_id
		WHERE v.tenant_id=$1 ORDER BY v.date DESC LIMIT $2 OFFSET $3`, u.ID, limit, offset)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		v, a := &Visit{}, &Apartment{}
		var bName, bPhone *string
		if err := rows.Scan(&v.ID, &v.ApartmentID, &v.TenantID, &v.Date, &v.Slot, &v.Note, &v.Status, &v.CreatedAt, &v.OpportunityID,
			&a.ID, &a.OwnerID, &a.BrokerID, &a.Status, &a.UnitType, &a.AreaName, &a.AreaShort, &a.AddressKind, &a.Address,
			&a.Lat, &a.Lng, &a.Sqm, &a.Floor, &a.Beds, &a.Baths, &a.Receptions, &a.Balconies, &a.Furnishing, &a.Kitchen, &a.Amenities, &a.Rent,
			&a.DepositMonths, &a.MinContract, &a.PayEvery, &a.AvailableFrom, &a.Suits, &a.Pets, &a.Description, &a.Photos, &a.Views, &a.CreatedAt, &a.OwnerCommissionPct, &a.TenantCommissionPct,
			&bName, &bPhone); err != nil {
			writeErr(w, err)
			return
		}
		out = append(out, map[string]any{"visit": v, "apartment": a.publicView(), "broker_name": bName, "broker_phone": bPhone})
	}
	writeJSON(w, 200, out)
}

// POST /visits/{id}/cancel (tenant)
func (s *Server) cancelVisit(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	var aptID string
	err := s.db.QueryRow(ctx, `UPDATE visits SET status='cancelled', updated_at=now() WHERE id=$1 AND tenant_id=$2 AND status IN ('new','confirmed')
		RETURNING apartment_id::text`, r.PathValue("id"), u.ID).Scan(&aptID)
	if err != nil {
		writeErr(w, errNotFound())
		return
	}
	if a, err := s.loadApt(ctx, aptID); err == nil && a.BrokerID != nil {
		s.emit(ctx, Event{Key: EvVisitCancelled, To: map[string]string{"broker": *a.BrokerID}, Args: map[string]string{"tenant": u.Name, "apartment": a.title()},
			Apt: a.ID})
	}
	writeJSON(w, 200, map[string]string{"status": "cancelled"})
}

// brokerVisit loads a visit on one of the broker's apartments.
func (s *Server) brokerVisit(ctx context.Context, id string, u *User) (*Visit, *Apartment, error) {
	v, err := scanVisit(s.db.QueryRow(ctx, `SELECT `+visitCols+` FROM visits v WHERE v.id=$1`, id))
	if err != nil {
		return nil, nil, errNotFound()
	}
	a, err := s.loadApt(ctx, v.ApartmentID)
	if err != nil || a.BrokerID == nil || *a.BrokerID != u.ID {
		return nil, nil, errNotFound()
	}
	return v, a, nil
}

// POST /visits/{id}/take-over {date?, slot?, stage?}: the broker confirms the visit and opens a deal on the apartment.
func (s *Server) takeOverVisit(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Date, Slot, Stage string }
	_ = readJSON(r, &in)
	ctx := r.Context()
	v, a, err := s.brokerVisit(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	if v.Status != "new" {
		writeErr(w, errConflict("This visit was already handled"))
		return
	}
	if in.Date == "" {
		in.Date = v.Date
	}
	if in.Slot == "" {
		in.Slot = v.Slot
	}
	if in.Stage == "" {
		in.Stage = "Visit scheduled"
	}
	if err := validDate(in.Date, false); err != nil || slots[in.Slot] == "" || !boardStage(in.Stage) {
		writeErr(w, errBadRequest("Pick a valid day, time and stage"))
		return
	}
	var oppID string
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `UPDATE visits SET status='confirmed', date=$2, slot=$3, updated_at=now() WHERE id=$1`, v.ID, in.Date, in.Slot); err != nil {
			return err
		}
		if err := t.QueryRow(ctx, `INSERT INTO opportunities(apartment_id, broker_id, tenant_id, visit_id, stage) VALUES ($1,$2,$3,$4,$5) RETURNING id::text`,
			a.ID, u.ID, v.TenantID, v.ID, in.Stage).Scan(&oppID); err != nil {
			return err
		}
		_, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,'Opportunity opened from the visit request.')`, oppID, u.ID)
		return err
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	when := in.Date + " · " + in.Slot
	s.emit(ctx, Event{Key: EvVisitConfirmed, To: map[string]string{"tenant": v.TenantID, "owner": a.OwnerID},
		Args: map[string]string{"apartment": a.title(), "when": when}, Apt: a.ID})
	o, err := s.loadOpportunity(ctx, oppID)
	ok(w, o, err)
}

// PATCH /visits/{id} {date, slot}: the broker moves a confirmed visit.
func (s *Server) rescheduleVisit(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Date, Slot string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	ctx := r.Context()
	v, a, err := s.brokerVisit(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	if err := validDate(in.Date, false); err != nil || slots[in.Slot] == "" {
		writeErr(w, errBadRequest("Pick a valid day and time"))
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE visits SET date=$2, slot=$3, updated_at=now() WHERE id=$1`, v.ID, in.Date, in.Slot); err != nil {
		writeErr(w, err)
		return
	}
	if v.Status == "confirmed" {
		s.emit(ctx, Event{Key: EvVisitConfirmed, To: map[string]string{"tenant": v.TenantID}, Args: map[string]string{"apartment": a.title(), "when": in.Date + " · " + in.Slot},
			Apt: a.ID})
	}
	v, err = scanVisit(s.db.QueryRow(ctx, `SELECT `+visitCols+` FROM visits v WHERE v.id=$1`, v.ID))
	ok(w, v, err)
}

// ---------- opportunities (deals) ----------

var allStages = []string{"Visit scheduled", "Visited", "Negotiating", "Won", "Lost"}

func boardStage(s string) bool {
	return s == "Visit scheduled" || s == "Visited" || s == "Negotiating" || s == "Won"
}

type Note struct {
	At   string `json:"at"`
	Text string `json:"text"`
}

type Opportunity struct {
	ID          string  `json:"id"`
	ApartmentID string  `json:"apartment_id"`
	BrokerID    string  `json:"broker_id"`
	TenantID    string  `json:"tenant_id"`
	VisitID     string  `json:"visit_id"`
	Stage       string  `json:"stage"`
	OfferedRent *int    `json:"offered_rent"`
	LostReason  string  `json:"lost_reason"`
	LostAt      *string `json:"lost_at"`
	CreatedAt   string  `json:"created_at"`
	UpdatedAt   string  `json:"updated_at"`
	TenantName  string  `json:"tenant_name"`
	TenantPhone string  `json:"tenant_phone"`
	VisitDate   string  `json:"visit_date"`
	VisitSlot   string  `json:"visit_slot"`
	Notes       []Note  `json:"notes"`
	// Proof the property manager uploaded that the platform commission was paid; required to mark a deal Won.
	CommissionProof *CommissionProof `json:"commission_proof"`
	Contract        *struct {
		ID     string `json:"id"`
		Status string `json:"status"`
	} `json:"contract"`
}

const oppCols = `o.id::text, o.apartment_id::text, o.broker_id::text, o.tenant_id::text, o.visit_id::text, o.stage, o.offered_rent, o.lost_reason,
	to_char(o.lost_at,'YYYY-MM-DD'), to_char(o.created_at,'YYYY-MM-DD'), to_char(o.updated_at,'YYYY-MM-DD'), t.name, t.phone,
	to_char(v.date,'YYYY-MM-DD'), v.slot, o.commission_proof,
	(SELECT c.id::text FROM contracts c WHERE c.opportunity_id=o.id AND c.status <> 'ended' LIMIT 1),
	(SELECT c.status FROM contracts c WHERE c.opportunity_id=o.id AND c.status <> 'ended' LIMIT 1)`

const oppFrom = ` FROM opportunities o JOIN users t ON t.id=o.tenant_id JOIN visits v ON v.id=o.visit_id `

func scanOpp(row pgx.Row) (*Opportunity, error) {
	o := &Opportunity{Notes: []Note{}}
	var cid, cstatus *string
	err := row.Scan(&o.ID, &o.ApartmentID, &o.BrokerID, &o.TenantID, &o.VisitID, &o.Stage, &o.OfferedRent, &o.LostReason, &o.LostAt,
		&o.CreatedAt, &o.UpdatedAt, &o.TenantName, &o.TenantPhone, &o.VisitDate, &o.VisitSlot, &o.CommissionProof, &cid, &cstatus)
	if cid != nil {
		o.Contract = &struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		}{*cid, *cstatus}
	}
	return o, err
}

// loadOpportunity returns a deal with all its notes (opportunity_notes_idx).
func (s *Server) loadOpportunity(ctx context.Context, id string) (*Opportunity, error) {
	o, err := scanOpp(s.db.QueryRow(ctx, `SELECT `+oppCols+oppFrom+`WHERE o.id=$1`, id))
	if err != nil {
		return nil, err
	}
	rows, err := s.db.Query(ctx, `SELECT to_char(created_at,'YYYY-MM-DD'), body FROM opportunity_notes WHERE opportunity_id=$1 ORDER BY created_at`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var n Note
		if err := rows.Scan(&n.At, &n.Text); err != nil {
			return nil, err
		}
		o.Notes = append(o.Notes, n)
	}
	return o, rows.Err()
}

func (s *Server) brokerOpp(ctx context.Context, id string, u *User) (*Opportunity, *Apartment, error) {
	o, err := s.loadOpportunity(ctx, id)
	if err != nil || o.BrokerID != u.ID {
		return nil, nil, errNotFound()
	}
	a, err := s.loadApt(ctx, o.ApartmentID)
	return o, a, err
}

// GET /opportunities/{id}
func (s *Server) getOpportunity(w http.ResponseWriter, r *http.Request, u *User) {
	o, a, err := s.brokerOpp(r.Context(), r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	owner, _ := s.loadUser(r.Context(), a.OwnerID)
	writeJSON(w, 200, map[string]any{"opportunity": o, "apartment": a, "owner": owner, "commission": s.dealCommission(r.Context(), o, a), "contract": s.contractStatus(r.Context(), o)})
}

// PATCH /opportunities/{id} {stage?, offered_rent?}: dragging a card, reopening a lost deal, saving the offer.
func (s *Server) updateOpportunity(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct {
		Stage       *string `json:"stage"`
		OfferedRent *int    `json:"offered_rent"`
		ClearOffer  bool    `json:"clear_offer"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	ctx := r.Context()
	o, a, err := s.brokerOpp(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	err = s.tx(ctx, func(t pgx.Tx) error {
		if in.Stage != nil && *in.Stage != o.Stage {
			if !boardStage(*in.Stage) {
				return errBadRequest("Use 'mark as lost' to lose a deal")
			}
			if *in.Stage == "Won" && o.CommissionProof == nil {
				return errBadRequest("Upload proof that the platform commission was paid to close the deal")
			}
			if _, err := t.Exec(ctx, `UPDATE opportunities SET stage=$2, lost_reason='', lost_at=NULL, updated_at=now(),
				commission_proof=CASE WHEN $2='Won' THEN commission_proof END, won_at=CASE WHEN $2='Won' THEN won_at END WHERE id=$1`, /* leaving Won drops the proof: it's asked again next time */ o.ID, *in.Stage); err != nil {
				return err
			}
			if *in.Stage == "Visited" {
				if _, err := t.Exec(ctx, `UPDATE visits SET status='done', updated_at=now() WHERE id=$1 AND status='confirmed'`, o.VisitID); err != nil {
					return err
				}
			}
			if _, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,$3)`, o.ID, u.ID, "Stage: "+*in.Stage); err != nil {
				return err
			}
		}
		if in.OfferedRent != nil || in.ClearOffer {
			if _, err := t.Exec(ctx, `UPDATE opportunities SET offered_rent=$2, updated_at=now() WHERE id=$1`, o.ID, in.OfferedRent); err != nil {
				return err
			}
			if in.OfferedRent != nil {
				if _, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,$3)`, o.ID, u.ID,
					"Offer: EGP "+strconv.Itoa(*in.OfferedRent)+" / month"); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	if in.Stage != nil && *in.Stage != o.Stage {
		en, ar := stageHeadline(*in.Stage)
		s.emit(ctx, Event{Key: EvDealStage, To: map[string]string{"owner": a.OwnerID}, Args: map[string]string{"apartment": a.title(), "stage": *in.Stage, "head_en": en, "head_ar": ar},
			Apt: a.ID})
	}
	o, err = s.loadOpportunity(ctx, o.ID)
	ok(w, o, err)
}

// POST /opportunities/{id}/notes {text}
func (s *Server) addOpportunityNote(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Text string }
	if err := readJSON(r, &in); err != nil || strings.TrimSpace(in.Text) == "" {
		writeErr(w, errBadRequest("Write a note"))
		return
	}
	ctx := r.Context()
	o, _, err := s.brokerOpp(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	if _, err := s.db.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,$3)`, o.ID, u.ID, strings.TrimSpace(in.Text)); err != nil {
		writeErr(w, err)
		return
	}
	_, _ = s.db.Exec(ctx, `UPDATE opportunities SET updated_at=now() WHERE id=$1`, o.ID)
	o, err = s.loadOpportunity(ctx, o.ID)
	ok(w, o, err)
}

// POST /opportunities/{id}/lost {reason}: the deal leaves the board for the Lost deals page.
func (s *Server) markLost(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Reason string }
	if err := readJSON(r, &in); err != nil || strings.TrimSpace(in.Reason) == "" {
		writeErr(w, errBadRequest("Write why it was lost"))
		return
	}
	ctx := r.Context()
	o, a, err := s.brokerOpp(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	reason := strings.TrimSpace(in.Reason)
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `UPDATE opportunities SET stage='Lost', lost_reason=$2, lost_at=now(), updated_at=now(), commission_proof=NULL, won_at=NULL WHERE id=$1`, o.ID, reason); err != nil {
			return err
		}
		_, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,'Stage: Lost'), ($1,$2,$3)`, o.ID, u.ID, reason)
		return err
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	s.emit(ctx, Event{Key: EvDealLost, To: map[string]string{"owner": a.OwnerID}, Args: map[string]string{"apartment": a.title(), "reason": reason},
		Apt: a.ID})
	o, err = s.loadOpportunity(ctx, o.ID)
	ok(w, o, err)
}

// board returns an apartment's new visit requests and its deals (opportunities_apartment_idx, visits_apartment_idx).
// For the owner (mask) tenant names show as "S*** ***", phones and broker notes are hidden.
func (s *Server) board(ctx context.Context, aptID string, mask bool) (map[string]any, error) {
	rows, err := s.db.Query(ctx, `SELECT `+visitCols+`, t.name FROM visits v JOIN users t ON t.id=v.tenant_id
		WHERE v.apartment_id=$1 AND v.status='new' ORDER BY v.date`, aptID)
	if err != nil {
		return nil, err
	}
	requests := []map[string]any{}
	for rows.Next() {
		v := &Visit{}
		var name string
		if err := rows.Scan(&v.ID, &v.ApartmentID, &v.TenantID, &v.Date, &v.Slot, &v.Note, &v.Status, &v.CreatedAt, &v.OpportunityID, &name); err != nil {
			rows.Close()
			return nil, err
		}
		if mask {
			name, v.Note = maskName(name), ""
		}
		requests = append(requests, map[string]any{"visit": v, "tenant_name": name})
	}
	rows.Close()
	rows, err = s.db.Query(ctx, `SELECT `+oppCols+`, (SELECT body FROM opportunity_notes n WHERE n.opportunity_id=o.id ORDER BY created_at DESC LIMIT 1)`+
		oppFrom+`WHERE o.apartment_id=$1 ORDER BY o.created_at DESC`, aptID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	opps := []*Opportunity{}
	for rows.Next() {
		o := &Opportunity{Notes: []Note{}}
		var cid, cstatus, last *string
		if err := rows.Scan(&o.ID, &o.ApartmentID, &o.BrokerID, &o.TenantID, &o.VisitID, &o.Stage, &o.OfferedRent, &o.LostReason, &o.LostAt,
			&o.CreatedAt, &o.UpdatedAt, &o.TenantName, &o.TenantPhone, &o.VisitDate, &o.VisitSlot, &o.CommissionProof, &cid, &cstatus, &last); err != nil {
			return nil, err
		}
		if cid != nil {
			o.Contract = &struct {
				ID     string `json:"id"`
				Status string `json:"status"`
			}{*cid, *cstatus}
		}
		if mask {
			o.TenantName, o.TenantPhone, o.LostReason, o.CommissionProof = maskName(o.TenantName), "", "", nil
		} else if last != nil {
			o.Notes = []Note{{Text: *last}}
		}
		opps = append(opps, o)
	}
	return map[string]any{"requests": requests, "opportunities": opps}, rows.Err()
}

// maskName: "Sara Hassan" → "S*** ***".
func maskName(n string) string {
	f := strings.Fields(n)
	for i := range f {
		if i == 0 {
			f[i] = string([]rune(f[i])[:1]) + "***"
		} else {
			f[i] = "***"
		}
	}
	return strings.Join(f, " ")
}

// CommissionProof: the platform commission on a deal is paid by both sides, so each side has its own receipt(s).
type CommissionProof struct {
	Tenant *CommissionPart `json:"tenant"`
	Owner  *CommissionPart `json:"owner"`
	Amount int             `json:"amount"` // tenant + owner
	Note   string          `json:"note"`
	At     string          `json:"at"`
	By     string          `json:"by"`
}

type CommissionPart struct {
	Amount int         `json:"amount"`
	Method string      `json:"method"`
	Files  []ProofFile `json:"files"`
}

// dealCommission: what Shaqah expects for a deal, from the contract (if any), the offer or the asking rent,
// and the apartment's commission rates (both are a % of a year's rent).
func (s *Server) dealCommission(ctx context.Context, o *Opportunity, a *Apartment) map[string]any {
	rent := 0
	if a.Rent != nil {
		rent = *a.Rent
	}
	if o.OfferedRent != nil {
		rent = *o.OfferedRent
	}
	if o.Contract != nil {
		_ = s.db.QueryRow(ctx, `SELECT rent FROM contracts WHERE id=$1`, o.Contract.ID).Scan(&rent)
	}
	tenant := int(math.Round(float64(rent*12) * a.TenantCommissionPct / 100))
	owner := int(math.Round(float64(rent*12) * a.OwnerCommissionPct / 100))
	return map[string]any{"rent": rent, "tenant_pct": a.TenantCommissionPct, "owner_pct": a.OwnerCommissionPct, "tenant": tenant, "owner": owner, "total": tenant + owner}
}

// POST /opportunities/{id}/win {tenant:{method,files}, owner:{method,files}, note}: closes the deal as Won.
// It needs proof of the tenant's commission and, when the owner rate is above 0, of the owner's.
func (s *Server) winDeal(w http.ResponseWriter, r *http.Request, u *User) {
	type part struct {
		Method string      `json:"method"`
		Files  []ProofFile `json:"files"`
	}
	var in struct {
		Tenant *part  `json:"tenant"`
		Owner  *part  `json:"owner"`
		Note   string `json:"note"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	checkFiles := func(p *part, who string) error {
		if p == nil || len(p.Files) == 0 {
			return errBadRequest("Upload proof that the " + who + " paid the platform commission")
		}
		if len(p.Files) > 5 {
			return errBadRequest("At most 5 files each")
		}
		for _, f := range p.Files {
			if uploadName(f.URL) == "" && !strings.HasPrefix(f.URL, "https://") {
				return errBadRequest("Upload the files first")
			}
		}
		return nil
	}
	ctx := r.Context()
	o, a, err := s.brokerOpp(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	if o.Stage == "Lost" {
		writeErr(w, errConflict("Reopen the deal first"))
		return
	}
	if err := s.contractReady(ctx, o); err != nil {
		writeErr(w, err)
		return
	}
	c := s.dealCommission(ctx, o, a)
	if err := checkFiles(in.Tenant, "tenant"); err != nil {
		writeErr(w, err)
		return
	}
	proof := CommissionProof{Amount: c["total"].(int), Note: strings.TrimSpace(in.Note), At: time.Now().Format("2006-01-02"), By: u.Name,
		Tenant: &CommissionPart{Amount: c["tenant"].(int), Method: strings.TrimSpace(in.Tenant.Method), Files: in.Tenant.Files}}
	if c["owner"].(int) > 0 {
		if err := checkFiles(in.Owner, "owner"); err != nil {
			writeErr(w, err)
			return
		}
		proof.Owner = &CommissionPart{Amount: c["owner"].(int), Method: strings.TrimSpace(in.Owner.Method), Files: in.Owner.Files}
	}
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `UPDATE opportunities SET stage='Won', commission_proof=$2, won_at=now(), lost_reason='', lost_at=NULL, updated_at=now() WHERE id=$1`, o.ID, proof); err != nil {
			return err
		}
		_, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,'Stage: Won'), ($1,$2,$3)`, o.ID, u.ID,
			"Commission proof uploaded: EGP "+strconv.Itoa(proof.Amount))
		return err
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	if o.Stage != "Won" {
		en, ar := stageHeadline("Won")
		s.emit(ctx, Event{Key: EvDealStage, To: map[string]string{"owner": a.OwnerID}, Args: map[string]string{"apartment": a.title(), "stage": "Won", "head_en": en, "head_ar": ar}, Apt: a.ID})
	}
	s.emit(ctx, Event{Key: EvCommissionPaid, To: map[string]string{"admin": "*"}, Args: map[string]string{"apartment": a.title(), "broker": u.Name, "amount": egp(proof.Amount)},
		Link: "/admin"})
	o, err = s.loadOpportunity(ctx, o.ID)
	ok(w, o, err)
}

// contractReady: a deal is closed only after its contract is filled in (every detail of the template) or already active.
func (s *Server) contractReady(ctx context.Context, o *Opportunity) error {
	if o.Contract == nil {
		return errBadRequest("Create and fill in the contract before closing the deal")
	}
	c, err := s.loadContract(ctx, o.Contract.ID)
	if err != nil {
		return err
	}
	if c.Status == "draft" && len(c.missing()) > 0 {
		return errBadRequest("Fill in the contract before closing the deal. Still missing: " + strings.Join(c.missing(), ", "))
	}
	if len(c.SignedFiles) == 0 {
		return errBadRequest("Upload the signed contract before closing the deal")
	}
	return nil
}

// contractStatus for the close-deal window: does the deal have a contract, and what is still missing.
func (s *Server) contractStatus(ctx context.Context, o *Opportunity) map[string]any {
	if o.Contract == nil {
		return map[string]any{"id": nil, "missing": []string{}, "filled": false, "signed": false, "ready": false}
	}
	c, err := s.loadContract(ctx, o.Contract.ID)
	if err != nil {
		return map[string]any{"id": o.Contract.ID, "missing": []string{}, "filled": false, "signed": false, "ready": false}
	}
	m := []string{}
	if c.Status == "draft" {
		m = c.missing()
	}
	signed := len(c.SignedFiles) > 0
	return map[string]any{"id": c.ID, "status": c.Status, "missing": m, "filled": len(m) == 0, "signed": signed, "ready": len(m) == 0 && signed}
}
