package app

import (
	"context"
	"math"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type InventoryItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Qty         int    `json:"qty"`
	Condition   string `json:"condition"`
	Value       int    `json:"value"`
	InvoiceURL  string `json:"invoice_url"`
	InvoiceName string `json:"invoice"`
}

type Contract struct {
	ID                  string          `json:"id"`
	ApartmentID         string          `json:"apartment_id"`
	OwnerID             string          `json:"owner_id"`
	TenantID            *string         `json:"tenant_id"`
	BrokerID            *string         `json:"broker_id"`
	OpportunityID       *string         `json:"opportunity_id"`
	Status              string          `json:"status"`
	TenantName          string          `json:"tenant_name"`  // as written in the contract (full name as on the ID)
	TenantLabel         string          `json:"tenant_label"` // for screens: the contract name, or the account name while it is blank
	TenantPhone         string          `json:"tenant_phone"`
	TenantIDNo          string          `json:"tenant_id_no"`
	TenantAddress       string          `json:"tenant_address"`
	LandlordName        string          `json:"landlord_name"`
	LandlordIDNo        string          `json:"landlord_id_no"`
	LandlordAddress     string          `json:"landlord_address"`
	UnitDesc            string          `json:"unit_desc"`
	Court               string          `json:"court"`
	PayEvery            string          `json:"pay_every"`    // Monthly, Every 3 months or Every 6 months
	SignedFiles         []ProofFile     `json:"signed_files"` // the signed lease (scan or PDF), needed to close the deal
	SignedAt            string          `json:"signed_at"`
	Checkin             []CheckinArea   `json:"checkin"` // move-in report, annex 2 // the competent court in the jurisdiction clause
	Start               string          `json:"start"`
	End                 string          `json:"end"`
	Months              int             `json:"months"`
	Rent                int             `json:"rent"`
	Deposit             *int            `json:"deposit"` // null until someone fills it in
	PayDay              *int            `json:"pay_day"`
	IncreasePct         *float64        `json:"increase_pct"`
	Utilities           []string        `json:"utilities"`
	NoticeDays          *int            `json:"notice_days"`
	LateMonths          *int            `json:"late_months"`
	FileURL             string          `json:"file_url"`
	FileName            string          `json:"file_name"`
	SentToOwner         bool            `json:"sent_to_owner"`
	UpdatedBy           *string         `json:"updated_by"`
	UpdatedByName       *string         `json:"updated_by_name"`
	OwnerCommissionPct  *float64        `json:"owner_commission_pct"`
	TenantCommissionPct *float64        `json:"tenant_commission_pct"`
	OwnerCommission     *int            `json:"owner_commission"`
	TenantCommission    *int            `json:"tenant_commission"`
	CreatedAt           string          `json:"created_at"`
	Inventory           []InventoryItem `json:"inventory"`
}

const contractCols = `c.id::text, c.apartment_id::text, c.owner_id::text, c.tenant_id::text, c.broker_id::text, c.opportunity_id::text, c.status,
	c.tenant_name, c.tenant_phone, c.tenant_id_no, c.tenant_address, c.landlord_name, c.landlord_id_no, c.landlord_address, c.unit_desc, c.court, c.pay_every, c.signed_files, COALESCE(to_char(c.signed_at,'YYYY-MM-DD'),''), c.checkin,
	COALESCE(to_char(c.start_date,'YYYY-MM-DD'),''), COALESCE(to_char((c.start_date + make_interval(months => c.months))::date - 1,'YYYY-MM-DD'),''),
	COALESCE(c.months,0), c.rent, c.deposit,
	c.pay_day, c.increase_pct::float8, c.utilities, c.notice_days, c.late_months, c.file_url, c.file_name, c.sent_to_owner, c.updated_by::text,
	(SELECT name FROM users WHERE id=c.updated_by), c.owner_commission_pct::float8, c.tenant_commission_pct::float8, c.owner_commission,
	c.tenant_commission, to_char(c.created_at,'YYYY-MM-DD'),
	COALESCE(NULLIF(c.tenant_name,''), (SELECT name FROM users WHERE id=c.tenant_id), '')`

func scanContract(row pgx.Row) (*Contract, error) {
	c := &Contract{Inventory: []InventoryItem{}}
	return c, row.Scan(&c.ID, &c.ApartmentID, &c.OwnerID, &c.TenantID, &c.BrokerID, &c.OpportunityID, &c.Status, &c.TenantName, &c.TenantPhone,
		&c.TenantIDNo, &c.TenantAddress, &c.LandlordName, &c.LandlordIDNo, &c.LandlordAddress, &c.UnitDesc, &c.Court, &c.PayEvery, &c.SignedFiles, &c.SignedAt, &c.Checkin, &c.Start, &c.End, &c.Months,
		&c.Rent, &c.Deposit, &c.PayDay, &c.IncreasePct, &c.Utilities, &c.NoticeDays, &c.LateMonths, &c.FileURL, &c.FileName, &c.SentToOwner,
		&c.UpdatedBy, &c.UpdatedByName, &c.OwnerCommissionPct, &c.TenantCommissionPct, &c.OwnerCommission, &c.TenantCommission, &c.CreatedAt, &c.TenantLabel)
}

// loadContract returns a contract with its furniture list (inventory_contract_idx).
func (s *Server) loadContract(ctx context.Context, id string) (*Contract, error) {
	c, err := scanContract(s.db.QueryRow(ctx, `SELECT `+contractCols+` FROM contracts c WHERE c.id=$1`, id))
	if err != nil {
		return nil, err
	}
	rows, err := s.db.Query(ctx, `SELECT id::text, name, qty, condition, value, invoice_url, invoice_name FROM inventory_items WHERE contract_id=$1 ORDER BY position`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var i InventoryItem
		if err := rows.Scan(&i.ID, &i.Name, &i.Qty, &i.Condition, &i.Value, &i.InvoiceURL, &i.InvoiceName); err != nil {
			return nil, err
		}
		c.Inventory = append(c.Inventory, i)
	}
	return c, rows.Err()
}

// canSee: the owner, the broker on it and its tenant.
func (c *Contract) canSee(u *User) bool {
	return c.OwnerID == u.ID || (c.BrokerID != nil && *c.BrokerID == u.ID) || (c.TenantID != nil && *c.TenantID == u.ID) || u.Role == "admin"
}

var idNoRe = regexp.MustCompile(`^\d{14}$`)

// missing lists what the draft still needs before the owner can approve.
func (c *Contract) missing() []string {
	m := []string{}
	add := func(cond bool, s string) {
		if cond {
			m = append(m, s)
		}
	}
	add(strings.TrimSpace(c.LandlordName) == "", "owner's name")
	add(!idNoRe.MatchString(c.LandlordIDNo), "owner's national ID")
	add(strings.TrimSpace(c.LandlordAddress) == "", "owner's address")
	add(strings.TrimSpace(c.TenantName) == "", "tenant's name")
	add(!idNoRe.MatchString(c.TenantIDNo), "tenant's national ID")
	add(strings.TrimSpace(c.TenantAddress) == "", "tenant's address")
	add(strings.TrimSpace(c.UnitDesc) == "", "apartment address")
	add(strings.TrimSpace(c.Court) == "", "competent court")
	add(c.Start == "", "start date")
	add(c.Months <= 0, "duration")
	add(c.Rent <= 0, "monthly rent")
	add(c.Deposit == nil, "deposit")
	add(c.PayDay == nil, "rent due day")
	add(c.IncreasePct == nil, "yearly increase")
	add(c.NoticeDays == nil, "notice to end early")
	add(c.LateMonths == nil, "months of unpaid rent that end the contract")
	for _, i := range c.Inventory {
		if strings.TrimSpace(i.Name) == "" {
			m = append(m, "item names on the furniture list")
			break
		}
	}
	return m
}

// GET /contracts/{id} → the contract, its payments (when active) and the apartment.
func (s *Server) getContract(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || !c.canSee(u) {
		writeErr(w, errNotFound())
		return
	}
	a, err := s.loadApt(ctx, c.ApartmentID)
	if err != nil {
		writeErr(w, err)
		return
	}
	pays, err := s.payments(ctx, c.ID)
	ok(w, map[string]any{"contract": c, "apartment": a, "payments": pays, "missing": c.missing()}, err)
}

// POST /opportunities/{id}/contract (broker): a draft filled in from the deal.
func (s *Server) draftContract(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	o, a, err := s.brokerOpp(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	if o.Contract != nil {
		c, err := s.loadContract(ctx, o.Contract.ID)
		ok(w, c, err)
		return
	}
	if o.Stage == "Lost" {
		writeErr(w, errConflict("Reopen the deal first"))
		return
	}
	// The draft starts blank: names, phone, address, dates, money and terms are all typed in, nothing is copied.
	var id string
	err = s.tx(ctx, func(t pgx.Tx) error {
		// The one value carried over: the payment plan the owner chose in the ad (editable in the draft).
		plan := a.PayEvery
		if payMonths(plan) == 0 {
			plan = "Monthly"
		}
		if err := t.QueryRow(ctx, `INSERT INTO contracts(apartment_id, owner_id, tenant_id, broker_id, opportunity_id, rent, pay_every, updated_by)
			VALUES ($1,$2,$3,$4,$5,0,$6,$4) RETURNING id::text`, a.ID, a.OwnerID, o.TenantID, u.ID, o.ID, plan).Scan(&id); err != nil {
			return err
		}
		_, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, author_id, body) VALUES ($1,$2,'Contract draft started.')`, o.ID, u.ID)
		return err
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	c, err := s.loadContract(ctx, id)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 201, c)
}

type contractInput struct {
	TenantName      *string          `json:"tenant_name"`
	TenantPhone     *string          `json:"tenant_phone"`
	TenantIDNo      *string          `json:"tenant_id_no"`
	TenantAddress   *string          `json:"tenant_address"`
	LandlordName    *string          `json:"landlord_name"`
	LandlordIDNo    *string          `json:"landlord_id_no"`
	LandlordAddress *string          `json:"landlord_address"`
	UnitDesc        *string          `json:"unit_desc"`
	Court           *string          `json:"court"`
	PayEvery        *string          `json:"pay_every"`
	Start           *string          `json:"start"`
	Months          *int             `json:"months"`
	Rent            *int             `json:"rent"`
	Deposit         *int             `json:"deposit"`
	PayDay          *int             `json:"pay_day"`
	IncreasePct     *float64         `json:"increase_pct"`
	Utilities       *[]string        `json:"utilities"`
	NoticeDays      *int             `json:"notice_days"`
	LateMonths      *int             `json:"late_months"`
	FileURL         *string          `json:"file_url"`
	FileName        *string          `json:"file_name"`
	Inventory       *[]InventoryItem `json:"inventory"`
}

func (in *contractInput) validate() error {
	if in.Start != nil {
		if _, err := time.Parse("2006-01-02", *in.Start); err != nil {
			return errBadRequest("Start date must be YYYY-MM-DD")
		}
	}
	switch {
	case in.Months != nil && (*in.Months < 1 || *in.Months > 120):
		return errBadRequest("Duration must be 1 to 120 months")
	case in.Rent != nil && *in.Rent < 0, in.Deposit != nil && *in.Deposit < 0:
		return errBadRequest("Amounts can't be negative")
	case in.PayDay != nil && (*in.PayDay < 1 || *in.PayDay > 28):
		return errBadRequest("Rent due day must be 1 to 28")
	case in.IncreasePct != nil && (*in.IncreasePct < 0 || *in.IncreasePct > 100):
		return errBadRequest("Yearly increase must be 0 to 100%")
	case in.PayEvery != nil && payMonths(*in.PayEvery) == 0:
		return errBadRequest("Payment plan must be monthly, every 3 months or every 6 months")
	}
	for _, p := range []*string{in.TenantIDNo, in.LandlordIDNo} {
		if p != nil {
			*p = digitsOnly(*p)
		}
	}
	return nil
}

// PUT /contracts/{id} (owner or broker, drafts only): both fill in the same draft. Only the owner attaches invoices.
func (s *Server) updateContract(w http.ResponseWriter, r *http.Request, u *User) {
	var in contractInput
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if err := in.validate(); err != nil {
		writeErr(w, err)
		return
	}
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || !(c.OwnerID == u.ID || (c.BrokerID != nil && *c.BrokerID == u.ID)) {
		writeErr(w, errNotFound())
		return
	}
	if c.Status != "draft" {
		writeErr(w, errConflict("Only a draft can be edited"))
		return
	}
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `UPDATE contracts SET tenant_name=COALESCE($2,tenant_name), tenant_phone=COALESCE($3,tenant_phone),
			tenant_id_no=COALESCE($4,tenant_id_no), tenant_address=COALESCE($5,tenant_address), landlord_name=COALESCE($6,landlord_name),
			landlord_id_no=COALESCE($7,landlord_id_no), landlord_address=COALESCE($8,landlord_address), unit_desc=COALESCE($9,unit_desc),
			start_date=COALESCE($10::date,start_date), months=COALESCE($11,months), rent=COALESCE($12,rent), deposit=COALESCE($13,deposit),
			pay_day=COALESCE($14,pay_day), increase_pct=COALESCE($15,increase_pct), utilities=COALESCE($16,utilities),
			notice_days=COALESCE($17,notice_days), late_months=COALESCE($18,late_months), file_url=COALESCE($19,file_url),
			file_name=COALESCE($20,file_name), court=COALESCE($22,court), pay_every=COALESCE($23,pay_every), updated_by=$21, updated_at=now() WHERE id=$1`,
			c.ID, in.TenantName, in.TenantPhone, in.TenantIDNo, in.TenantAddress, in.LandlordName, in.LandlordIDNo, in.LandlordAddress, in.UnitDesc,
			in.Start, in.Months, in.Rent, in.Deposit, in.PayDay, in.IncreasePct, in.Utilities, in.NoticeDays, in.LateMonths, in.FileURL, in.FileName, u.ID, in.Court, in.PayEvery); err != nil {
			return err
		}
		if in.Inventory == nil {
			return nil
		}
		old := map[string]InventoryItem{}
		for _, i := range c.Inventory {
			old[i.ID] = i
		}
		if _, err := t.Exec(ctx, `DELETE FROM inventory_items WHERE contract_id=$1`, c.ID); err != nil {
			return err
		}
		for pos, i := range *in.Inventory {
			if prev, had := old[i.ID]; u.Role != "owner" { // invoices are the owner's: the broker keeps what's there
				i.InvoiceURL, i.InvoiceName = "", ""
				if had {
					i.InvoiceURL, i.InvoiceName = prev.InvoiceURL, prev.InvoiceName
				}
			}
			if i.Qty < 1 {
				i.Qty = 1
			}
			if i.Condition == "" {
				i.Condition = "Good"
			}
			// Keep the client's id when it is a UUID, so items stay the same across autosaves.
			if _, err := t.Exec(ctx, `INSERT INTO inventory_items(id, contract_id, position, name, qty, condition, value, invoice_url, invoice_name)
				VALUES (CASE WHEN $9 ~ '^[0-9a-f-]{36}$' THEN $9::uuid ELSE gen_random_uuid() END,$1,$2,$3,$4,$5,$6,$7,$8)`,
				c.ID, pos, strings.TrimSpace(i.Name), i.Qty, i.Condition, max(i.Value, 0), i.InvoiceURL, i.InvoiceName, i.ID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	c, err = s.loadContract(ctx, c.ID)
	ok(w, map[string]any{"contract": c, "missing": c.missing()}, err)
}

// POST /contracts/{id}/send (broker): the draft goes to the owner for approval.
func (s *Server) sendContract(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || c.BrokerID == nil || *c.BrokerID != u.ID || c.Status != "draft" {
		writeErr(w, errNotFound())
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE contracts SET sent_to_owner=TRUE, updated_at=now() WHERE id=$1`, c.ID); err != nil {
		writeErr(w, err)
		return
	}
	a, _ := s.loadApt(ctx, c.ApartmentID)
	s.emit(ctx, Event{Key: EvContractSent, To: map[string]string{"owner": c.OwnerID}, Args: map[string]string{"tenant": c.TenantLabel, "apartment": a.title()},
		Apt: c.ApartmentID})
	c, err = s.loadContract(ctx, c.ID)
	ok(w, c, err)
}

// DELETE /contracts/{id} (broker, drafts only)
func (s *Server) deleteDraft(w http.ResponseWriter, r *http.Request, u *User) {
	tag, err := s.db.Exec(r.Context(), `DELETE FROM contracts WHERE id=$1 AND broker_id=$2 AND status='draft'`, r.PathValue("id"), u.ID)
	if err == nil && tag.RowsAffected() == 0 {
		err = errNotFound()
	}
	ok(w, map[string]bool{"deleted": true}, err)
}

// activate makes a contract the active lease: payment schedule, commissions at the apartment's rates, apartment rented.
// The deal itself is closed (Won) by the property manager with the commission proofs, not here.
func (s *Server) activate(ctx context.Context, t pgx.Tx, c *Contract) error {
	// The rates stamped on the apartment when it was listed, not today's settings.
	var st Settings
	if err := t.QueryRow(ctx, `SELECT owner_commission_pct::float8, tenant_commission_pct::float8 FROM apartments WHERE id=$1`, c.ApartmentID).Scan(&st.OwnerPct, &st.TenantPct); err != nil {
		return err
	}
	yearly := float64(c.Rent * 12)
	ownerFee, tenantFee := int(math.Round(yearly*st.OwnerPct/100)), int(math.Round(yearly*st.TenantPct/100))
	if _, err := t.Exec(ctx, `UPDATE contracts SET status='active', activated_at=now(), owner_commission_pct=$2, tenant_commission_pct=$3,
		owner_commission=$4, tenant_commission=$5, updated_at=now() WHERE id=$1`, c.ID, st.OwnerPct, st.TenantPct, ownerFee, tenantFee); err != nil {
		return err
	}
	// One payment per period of the plan: monthly → one a month; every 3 or 6 months → that many months' rent
	// at once (the last one covers whatever months are left).
	k := payMonths(c.PayEvery)
	if k == 0 {
		k = 1
	}
	if _, err := t.Exec(ctx, `INSERT INTO rent_payments(contract_id, due_date, amount)
		SELECT $1, (date_trunc('month', c.start_date) + make_interval(months => g * $2) + make_interval(days => c.pay_day - 1))::date,
			c.rent * LEAST($2, c.months - g * $2)
		FROM contracts c, generate_series(0, (c.months + $2 - 1) / $2 - 1) g WHERE c.id=$1`, c.ID, k); err != nil {
		return err
	}
	if _, err := t.Exec(ctx, `UPDATE apartments SET status='rented', updated_at=now() WHERE id=$1`, c.ApartmentID); err != nil {
		return err
	}
	if c.OpportunityID != nil {
		if _, err := t.Exec(ctx, `INSERT INTO opportunity_notes(opportunity_id, body) VALUES ($1,'Contract signed. Rent tracking started.')`, *c.OpportunityID); err != nil {
			return err
		}
	}
	return nil
}

// POST /contracts/{id}/approve (owner): needs every detail filled in.
func (s *Server) approveContract(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || c.OwnerID != u.ID {
		writeErr(w, errNotFound())
		return
	}
	if c.Status != "draft" {
		writeErr(w, errConflict("This contract is already active"))
		return
	}
	if m := c.missing(); len(m) > 0 {
		writeErr(w, errBadRequest("Still missing: "+strings.Join(m, ", ")))
		return
	}
	if err := s.tx(ctx, func(t pgx.Tx) error { return s.activate(ctx, t, c) }); err != nil {
		if strings.Contains(err.Error(), "contracts_one_active_idx") {
			err = errConflict("This apartment already has an active lease. End it first.")
		}
		writeErr(w, err)
		return
	}
	a, _ := s.loadApt(ctx, c.ApartmentID)
	to := map[string]string{}
	if c.TenantID != nil {
		to["tenant"] = *c.TenantID
	}
	if c.BrokerID != nil {
		to["broker"] = *c.BrokerID
	}
	s.emit(ctx, Event{Key: EvContractSigned, To: to, Args: map[string]string{"tenant": c.TenantLabel, "apartment": a.title(), "start": c.Start}, Apt: c.ApartmentID, Contract: c.ID})
	c, err = s.loadContract(ctx, c.ID)
	ok(w, c, err)
}

// POST /owner/contracts: a lease the owner adds by hand (or a renewal: renew_of), active right away.
func (s *Server) createContract(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct {
		ApartmentID string  `json:"apartment_id"`
		RenewOf     *string `json:"renew_of"`
		contractInput
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if err := in.validate(); err != nil {
		writeErr(w, err)
		return
	}
	ctx := r.Context()
	a, err := s.ownedApt(ctx, in.ApartmentID, u)
	if err != nil {
		writeErr(w, err)
		return
	}
	str := func(p *string) string {
		if p == nil {
			return ""
		}
		return strings.TrimSpace(*p)
	}
	num := func(p *int, def int) int {
		if p == nil {
			return def
		}
		return *p
	}
	phone := strings.TrimPrefix(digitsOnly(str(in.TenantPhone)), "0")
	switch {
	case str(in.TenantName) == "":
		writeErr(w, errBadRequest("Write the tenant's name"))
		return
	case !phoneRe.MatchString(phone):
		writeErr(w, errBadRequest("Enter an Egyptian mobile number, 11 digits starting with 01"))
		return
	case in.Rent == nil || *in.Rent < 1000:
		writeErr(w, errBadRequest("Enter the monthly rent"))
		return
	case in.Start == nil:
		writeErr(w, errBadRequest("Pick the start date"))
		return
	}
	inc := 10.0
	if in.IncreasePct != nil {
		inc = *in.IncreasePct
	}
	var id string
	err = s.tx(ctx, func(t pgx.Tx) error {
		var tenantID, brokerID *string
		_ = t.QueryRow(ctx, `SELECT id::text FROM users WHERE phone=$1 AND role='tenant' LIMIT 1`, "0"+phone).Scan(&tenantID)
		if in.RenewOf != nil {
			old, err := s.loadContract(ctx, *in.RenewOf)
			if err != nil || old.OwnerID != u.ID || old.ApartmentID != a.ID {
				return errNotFound()
			}
			tenantID, brokerID = old.TenantID, old.BrokerID
			if _, err := t.Exec(ctx, `UPDATE contracts SET status='ended', ended_at=now() WHERE id=$1 AND status='active'`, old.ID); err != nil {
				return err
			}
		}
		if err := t.QueryRow(ctx, `INSERT INTO contracts(apartment_id, owner_id, tenant_id, broker_id, tenant_name, tenant_phone, landlord_name, unit_desc,
			start_date, months, rent, deposit, pay_day, increase_pct, file_url, file_name, renewed_from, pay_every, updated_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$2) RETURNING id::text`,
			a.ID, u.ID, tenantID, brokerID, str(in.TenantName), "0"+phone, "", a.Address+"، "+a.AreaName, *in.Start, num(in.Months, 12), *in.Rent,
			num(in.Deposit, *in.Rent*a.DepositMonths), num(in.PayDay, 1), inc, str(in.FileURL), str(in.FileName), in.RenewOf, planOr(in.PayEvery, a.PayEvery)).Scan(&id); err != nil {
			return err
		}
		c, err := scanContract(t.QueryRow(ctx, `SELECT `+contractCols+` FROM contracts c WHERE c.id=$1`, id))
		if err != nil {
			return err
		}
		return s.activate(ctx, t, c)
	})
	if err != nil {
		if strings.Contains(err.Error(), "contracts_one_active_idx") {
			err = errConflict("This apartment already has an active lease. End it first.")
		}
		writeErr(w, err)
		return
	}
	c, err := s.loadContract(ctx, id)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 201, c)
}

// POST /contracts/{id}/end (owner): the apartment goes back to its broker (or to the admins for one).
func (s *Server) endContract(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || c.OwnerID != u.ID || c.Status != "active" {
		writeErr(w, errNotFound())
		return
	}
	err = s.tx(ctx, func(t pgx.Tx) error {
		if _, err := t.Exec(ctx, `UPDATE contracts SET status='ended', ended_at=now(), updated_at=now() WHERE id=$1`, c.ID); err != nil {
			return err
		}
		_, err := t.Exec(ctx, `UPDATE apartments SET status='listed', updated_at=now() WHERE id=$1`, c.ApartmentID)
		return err
	})
	if err != nil {
		writeErr(w, err)
		return
	}
	a, _ := s.loadApt(ctx, c.ApartmentID)
	to := map[string]string{}
	if c.TenantID != nil {
		to["tenant"] = *c.TenantID
	}
	if a.BrokerID != nil {
		to["broker"] = *a.BrokerID
	}
	s.emit(ctx, Event{Key: EvContractEnded, To: to, Args: map[string]string{"apartment": a.title()}, Apt: a.ID, Contract: c.ID})
	c, err = s.loadContract(ctx, c.ID)
	ok(w, c, err)
}

// payMonths: months per payment for a plan (0 = not a valid plan).
func payMonths(plan string) int {
	return map[string]int{"Monthly": 1, "Every 3 months": 3, "Every 6 months": 6}[plan]
}

// planOr: the chosen plan, else the ad's, else monthly.
func planOr(p *string, ad string) string {
	if p != nil && payMonths(*p) > 0 {
		return *p
	}
	if payMonths(ad) > 0 {
		return ad
	}
	return "Monthly"
}

// CheckinArea: one room or area in the move-in report.
type CheckinArea struct {
	ID        string   `json:"id"`
	Area      string   `json:"area"`
	Condition string   `json:"condition"`
	Notes     string   `json:"notes"`
	Photos    []string `json:"photos"`
}

// canWork: the owner or the property manager on the contract.
func (c *Contract) canWork(u *User) bool {
	return c.OwnerID == u.ID || (c.BrokerID != nil && *c.BrokerID == u.ID)
}

// PUT /contracts/{id}/checkin [areas] (owner or property manager; draft or active): the move-in report.
func (s *Server) putCheckin(w http.ResponseWriter, r *http.Request, u *User) {
	var in []CheckinArea
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if len(in) > 40 {
		writeErr(w, errBadRequest("At most 40 areas"))
		return
	}
	for i := range in {
		in[i].Area, in[i].Notes = strings.TrimSpace(in[i].Area), strings.TrimSpace(in[i].Notes)
		if in[i].Photos == nil {
			in[i].Photos = []string{}
		}
		if len(in[i].Photos) > 12 {
			writeErr(w, errBadRequest("At most 12 photos per area"))
			return
		}
		for _, ph := range in[i].Photos {
			if uploadName(ph) == "" && !strings.HasPrefix(ph, "https://") {
				writeErr(w, errBadRequest("Upload the photos first"))
				return
			}
		}
	}
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || !c.canWork(u) || c.Status == "ended" {
		writeErr(w, errNotFound())
		return
	}
	if _, err := s.db.Exec(ctx, `UPDATE contracts SET checkin=$2, updated_by=$3, updated_at=now() WHERE id=$1`, c.ID, in, u.ID); err != nil {
		writeErr(w, err)
		return
	}
	c, err = s.loadContract(ctx, c.ID)
	ok(w, c, err)
}

// PUT /contracts/{id}/signed {files:[{name,url}]} (property manager or owner): the signed lease. Needs every detail filled in.
// An empty list removes it.
func (s *Server) putSigned(w http.ResponseWriter, r *http.Request, u *User) {
	var in struct {
		Files []ProofFile `json:"files"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if len(in.Files) > 10 {
		writeErr(w, errBadRequest("At most 10 files"))
		return
	}
	for _, f := range in.Files {
		if uploadName(f.URL) == "" && !strings.HasPrefix(f.URL, "https://") {
			writeErr(w, errBadRequest("Upload the files first"))
			return
		}
	}
	ctx := r.Context()
	c, err := s.loadContract(ctx, r.PathValue("id"))
	if err != nil || !c.canWork(u) || c.Status == "ended" {
		writeErr(w, errNotFound())
		return
	}
	if c.Status == "draft" && len(c.missing()) > 0 {
		writeErr(w, errBadRequest("Fill in the contract before uploading the signed copy"))
		return
	}
	signedAt := "now()"
	if len(in.Files) == 0 {
		signedAt = "NULL"
	}
	if _, err := s.db.Exec(ctx, `UPDATE contracts SET signed_files=$2, signed_at=`+signedAt+`, updated_by=$3, updated_at=now() WHERE id=$1`, c.ID, in.Files, u.ID); err != nil {
		writeErr(w, err)
		return
	}
	c, err = s.loadContract(ctx, c.ID)
	ok(w, c, err)
}
