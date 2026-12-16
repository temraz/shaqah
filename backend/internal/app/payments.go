package app

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type ProofFile struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

type Claim struct {
	Method string      `json:"method"`
	Note   string      `json:"note"`
	At     string      `json:"at"`
	Files  []ProofFile `json:"files"`
}

type Payment struct {
	ID         string  `json:"id"`
	ContractID string  `json:"contract_id"`
	Due        string  `json:"due"`
	Amount     int     `json:"amount"`
	PaidAt     *string `json:"paid_at"`
	Method     string  `json:"method"`
	Status     string  `json:"status"` // paid | pending | late | due | upcoming
	Claim      *Claim  `json:"claim"`
	Proof      *Claim  `json:"proof"`
	Rejected   *Note   `json:"rejected"`
}

// paymentStatusSQL is the status the app shows: due = within 10 days.
const paymentStatusSQL = `CASE WHEN p.paid_at IS NOT NULL THEN 'paid' WHEN p.claim_at IS NOT NULL THEN 'pending'
	WHEN p.due_date < current_date THEN 'late' WHEN p.due_date <= current_date + 10 THEN 'due' ELSE 'upcoming' END`

const payCols = `p.id::text, p.contract_id::text, to_char(p.due_date,'YYYY-MM-DD'), p.amount, to_char(p.paid_at,'YYYY-MM-DD'), p.method,
	` + paymentStatusSQL + `, p.claim_method, p.claim_note, to_char(p.claim_at,'YYYY-MM-DD'), p.rejected_note, to_char(p.rejected_at,'YYYY-MM-DD')`

func scanPayment(row pgx.Row) (*Payment, error) {
	p := &Payment{}
	var cm, cn, rn string
	var ca, ra *string
	err := row.Scan(&p.ID, &p.ContractID, &p.Due, &p.Amount, &p.PaidAt, &p.Method, &p.Status, &cm, &cn, &ca, &rn, &ra)
	if ca != nil {
		p.Claim = &Claim{Method: cm, Note: cn, At: *ca, Files: []ProofFile{}}
	} else if p.PaidAt != nil && cm != "" { // an approved claim is kept as the receipt
		p.Proof = &Claim{Method: cm, Note: cn, At: *p.PaidAt, Files: []ProofFile{}}
	}
	if ra != nil && p.PaidAt == nil && ca == nil {
		p.Rejected = &Note{At: *ra, Text: rn}
	}
	return p, err
}

// payments returns a contract's schedule with proof files (rent_payments unique (contract_id, due_date), payment_files_payment_idx).
func (s *Server) payments(ctx context.Context, contractID string) ([]*Payment, error) {
	rows, err := s.db.Query(ctx, `SELECT `+payCols+` FROM rent_payments p WHERE p.contract_id=$1 ORDER BY p.due_date`, contractID)
	if err != nil {
		return nil, err
	}
	out := []*Payment{}
	byID := map[string]*Payment{}
	for rows.Next() {
		p, err := scanPayment(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, p)
		byID[p.ID] = p
	}
	rows.Close()
	frows, err := s.db.Query(ctx, `SELECT f.payment_id::text, f.name, f.url FROM payment_files f JOIN rent_payments p ON p.id=f.payment_id
		WHERE p.contract_id=$1 ORDER BY f.created_at`, contractID)
	if err != nil {
		return nil, err
	}
	defer frows.Close()
	for frows.Next() {
		var pid string
		var f ProofFile
		if err := frows.Scan(&pid, &f.Name, &f.URL); err != nil {
			return nil, err
		}
		if p := byID[pid]; p != nil {
			if p.Claim != nil {
				p.Claim.Files = append(p.Claim.Files, f)
			} else if p.Proof != nil {
				p.Proof.Files = append(p.Proof.Files, f)
			}
		}
	}
	return out, frows.Err()
}

// payCtx loads a payment with its contract and checks who is acting on it.
func (s *Server) payCtx(ctx context.Context, id string, u *User, role string) (*Payment, *Contract, error) {
	p, err := scanPayment(s.db.QueryRow(ctx, `SELECT `+payCols+` FROM rent_payments p WHERE p.id=$1`, id))
	if err != nil {
		return nil, nil, errNotFound()
	}
	c, err := s.loadContract(ctx, p.ContractID)
	if err != nil || c.Status != "active" {
		return nil, nil, errNotFound()
	}
	if (role == "owner" && c.OwnerID != u.ID) || (role == "tenant" && (c.TenantID == nil || *c.TenantID != u.ID)) {
		return nil, nil, errNotFound()
	}
	return p, c, nil
}

var payMethods = map[string]bool{"Bank transfer": true, "InstaPay": true, "Cash": true, "Cheque": true}

func monthOf(date string) string {
	t, err := time.Parse("2006-01-02", date)
	if err != nil {
		return date
	}
	return t.Format("January 2006")
}

func egp(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return "EGP " + s
}

// POST /payments/{id}/claim {method, note, files:[{name,url}]} (tenant): "I've paid", with proof.
func (s *Server) claimPayment(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct {
		Method string      `json:"method"`
		Note   string      `json:"note"`
		Files  []ProofFile `json:"files"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if !payMethods[in.Method] {
		writeErr(w, errBadRequest("How did you pay?"))
		return
	}
	if len(in.Files) == 0 || len(in.Files) > 5 {
		writeErr(w, errBadRequest("Attach at least one proof: a screenshot, PDF or photo of the receipt"))
		return
	}
	for _, f := range in.Files {
		if uploadName(f.URL) == "" {
			writeErr(w, errBadRequest("Upload the proof first"))
			return
		}
	}
	ctx := r.Context()
	p, c, err := s.payCtx(ctx, r.PathValue("id"), u, "tenant")
	if err != nil {
		writeErr(w, err)
		return
	}
	if p.PaidAt != nil {
		writeErr(w, errConflict("This month is already paid"))
		return
	}
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `DELETE FROM payment_files WHERE payment_id=$1`, p.ID); err != nil {
			return err
		}
		if _, err := t.Exec(ctx, `UPDATE rent_payments SET claim_method=$2, claim_note=$3, claim_at=now(), rejected_note='', rejected_at=NULL WHERE id=$1`,
			p.ID, in.Method, strings.TrimSpace(in.Note)); err != nil {
			return err
		}
		for _, f := range in.Files {
			if _, err := t.Exec(ctx, `INSERT INTO payment_files(payment_id, name, url) VALUES ($1,$2,$3)`, p.ID, f.Name, f.URL); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	s.emit(ctx, Event{Key: EvPaymentClaimed, To: map[string]string{"owner": c.OwnerID},
		Args: map[string]string{"tenant": c.TenantLabel, "month": monthOf(p.Due), "amount": egp(p.Amount)}, Apt: c.ApartmentID})
	s.writePayments(w, r, c.ID)
}

func (s *Server) writePayments(w http.ResponseWriter, r *http.Request, contractID string) {
	pays, err := s.payments(r.Context(), contractID)
	ok(w, pays, err)
}

func (s *Server) tenantTo(c *Contract) map[string]string {
	if c.TenantID == nil {
		return map[string]string{}
	}
	return map[string]string{"tenant": *c.TenantID}
}

// POST /payments/{id}/approve (owner): the tenant's proof is accepted → paid.
func (s *Server) approveClaim(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	p, c, err := s.payCtx(ctx, r.PathValue("id"), u, "owner")
	if err != nil {
		writeErr(w, err)
		return
	}
	if p.Claim == nil {
		writeErr(w, errConflict("There is no proof waiting for this month"))
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE rent_payments SET paid_at=current_date, method=claim_method, claim_at=NULL WHERE id=$1`, p.ID); err != nil {
		writeErr(w, err)
		return
	}
	s.emit(ctx, Event{Key: EvPaymentApproved, To: s.tenantTo(c), Args: map[string]string{"month": monthOf(p.Due), "amount": egp(p.Amount)}, Apt: c.ApartmentID, Contract: c.ID})
	s.writePayments(w, r, c.ID)
}

// POST /payments/{id}/reject {note} (owner): "not received"; the tenant can send new proof.
func (s *Server) rejectClaim(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Note string }
	if err := readJSON(r, &in); err != nil || strings.TrimSpace(in.Note) == "" {
		writeErr(w, errBadRequest("Write what is wrong"))
		return
	}
	ctx := r.Context()
	p, c, err := s.payCtx(ctx, r.PathValue("id"), u, "owner")
	if err != nil {
		writeErr(w, err)
		return
	}
	if p.Claim == nil {
		writeErr(w, errConflict("There is no proof waiting for this month"))
		return
	}
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `DELETE FROM payment_files WHERE payment_id=$1`, p.ID); err != nil {
			return err
		}
		_, err := t.Exec(ctx, `UPDATE rent_payments SET claim_at=NULL, claim_method='', claim_note='', rejected_note=$2, rejected_at=now() WHERE id=$1`,
			p.ID, strings.TrimSpace(in.Note))
		return err
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	s.emit(ctx, Event{Key: EvPaymentRejected, To: s.tenantTo(c), Args: map[string]string{"month": monthOf(p.Due), "note": strings.TrimSpace(in.Note)},
		Apt: c.ApartmentID, Contract: c.ID})
	s.writePayments(w, r, c.ID)
}

// POST /payments/{id}/mark-paid {method} (owner): received outside the app.
func (s *Server) markPaid(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct{ Method string }
	if err := readJSON(r, &in); err != nil || !payMethods[in.Method] {
		writeErr(w, errBadRequest("How was it paid?"))
		return
	}
	ctx := r.Context()
	p, c, err := s.payCtx(ctx, r.PathValue("id"), u, "owner")
	if err != nil {
		writeErr(w, err)
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE rent_payments SET paid_at=current_date, method=$2, claim_at=NULL, rejected_at=NULL, rejected_note='' WHERE id=$1 AND paid_at IS NULL`,
		p.ID, in.Method); err != nil {
		writeErr(w, err)
		return
	}
	s.emit(ctx, Event{Key: EvPaymentRecorded, To: s.tenantTo(c), Args: map[string]string{"month": monthOf(p.Due), "amount": egp(p.Amount)}, Apt: c.ApartmentID, Contract: c.ID})
	s.writePayments(w, r, c.ID)
}

// POST /payments/{id}/unmark (owner): undo a mistaken "received".
func (s *Server) unmarkPaid(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	p, c, err := s.payCtx(ctx, r.PathValue("id"), u, "owner")
	if err != nil {
		writeErr(w, err)
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE rent_payments SET paid_at=NULL, method='', claim_method='', claim_note='' WHERE id=$1`, p.ID); err != nil {
		writeErr(w, err)
		return
	}
	_, _ = s.db.Exec(ctx, `DELETE FROM payment_files WHERE payment_id=$1`, p.ID)
	s.writePayments(w, r, c.ID)
}
