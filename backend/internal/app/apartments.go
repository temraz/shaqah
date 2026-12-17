package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"math"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type Apartment struct {
	ID            string   `json:"id"`
	OwnerID       string   `json:"owner_id"`
	BrokerID      *string  `json:"broker_id"`
	Status        string   `json:"status"`
	UnitType      string   `json:"unit_type"`
	AreaName      string   `json:"area_name"`
	AreaShort     string   `json:"area_short"`
	AddressKind   string   `json:"address_kind"`
	Address       string   `json:"address"`
	Lat           *float64 `json:"lat"`
	Lng           *float64 `json:"lng"`
	Sqm           *int     `json:"sqm"`
	Floor         *int     `json:"floor"`
	Beds          int      `json:"beds"`
	Baths         int      `json:"baths"`
	Receptions    int      `json:"receptions"`
	Balconies     int      `json:"balconies"`
	Furnishing    string   `json:"furnishing"`
	Kitchen       string   `json:"kitchen"`
	Amenities     []string `json:"amenities"`
	Rent          *int     `json:"rent"`
	DepositMonths int      `json:"deposit_months"`
	MinContract   string   `json:"min_contract"`
	PayEvery      string   `json:"pay_every"`
	AvailableFrom string   `json:"available_from"`
	Suits         []string `json:"suits"`
	Pets          bool     `json:"pets"`
	Description   string   `json:"description"`
	Photos        []string `json:"photos"`
	Views         int      `json:"views"`
	CreatedAt     string   `json:"created_at"`
	// Commission rates stamped when the apartment was created (% of a year's rent).
	OwnerCommissionPct  float64 `json:"owner_commission_pct"`
	TenantCommissionPct float64 `json:"tenant_commission_pct"`
}

const aptCols = `a.id::text, a.owner_id::text, a.broker_id::text, a.status, a.unit_type, a.area_name, a.area_short, a.address_kind, a.address,
	a.lat, a.lng, a.sqm, a.floor, a.beds, a.baths, a.receptions, a.balconies, a.furnishing, a.kitchen, a.amenities, a.rent,
	a.deposit_months, a.min_contract, a.pay_every, COALESCE(to_char(a.available_from,'YYYY-MM-DD'),''), a.suits, a.pets,
	a.description, a.photos, a.views, to_char(a.created_at,'YYYY-MM-DD'), a.owner_commission_pct::float8, a.tenant_commission_pct::float8`

func scanApt(row pgx.Row) (*Apartment, error) {
	a := &Apartment{}
	err := row.Scan(&a.ID, &a.OwnerID, &a.BrokerID, &a.Status, &a.UnitType, &a.AreaName, &a.AreaShort, &a.AddressKind, &a.Address,
		&a.Lat, &a.Lng, &a.Sqm, &a.Floor, &a.Beds, &a.Baths, &a.Receptions, &a.Balconies, &a.Furnishing, &a.Kitchen, &a.Amenities, &a.Rent,
		&a.DepositMonths, &a.MinContract, &a.PayEvery, &a.AvailableFrom, &a.Suits, &a.Pets, &a.Description, &a.Photos, &a.Views, &a.CreatedAt, &a.OwnerCommissionPct, &a.TenantCommissionPct)
	return a, err
}

// scanAptWith reads an apartment followed by one extra text column.
func scanAptWith(row pgx.Row) (*Apartment, string, error) {
	a := &Apartment{}
	var extra string
	err := row.Scan(&a.ID, &a.OwnerID, &a.BrokerID, &a.Status, &a.UnitType, &a.AreaName, &a.AreaShort, &a.AddressKind, &a.Address,
		&a.Lat, &a.Lng, &a.Sqm, &a.Floor, &a.Beds, &a.Baths, &a.Receptions, &a.Balconies, &a.Furnishing, &a.Kitchen, &a.Amenities, &a.Rent,
		&a.DepositMonths, &a.MinContract, &a.PayEvery, &a.AvailableFrom, &a.Suits, &a.Pets, &a.Description, &a.Photos, &a.Views, &a.CreatedAt, &a.OwnerCommissionPct, &a.TenantCommissionPct, &extra)
	return a, extra, err
}

func scanApts(rows pgx.Rows, err error) ([]*Apartment, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*Apartment{}
	for rows.Next() {
		a, err := scanApt(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// Uses apartments_pkey.
func (s *Server) loadApt(ctx context.Context, id string) (*Apartment, error) {
	return scanApt(s.db.QueryRow(ctx, `SELECT `+aptCols+` FROM apartments a WHERE a.id=$1`, id))
}

// title is the apartment's short name in emails: "3-bedroom apartment · New Cairo".
func (a *Apartment) title() string {
	t := strings.ToLower(a.UnitType)
	if t == "" {
		t = "apartment"
	}
	if a.UnitType == "Studio" {
		return "Studio · " + a.AreaShort
	}
	return fmt.Sprintf("%d-bedroom %s · %s", a.Beds, t, a.AreaShort)
}

// publicView hides what tenants shouldn't see before a confirmed visit: the exact address and pin.
func (a *Apartment) publicView() *Apartment {
	c := *a
	c.Address = ""
	if c.Lat != nil && c.Lng != nil {
		lat, lng := math.Round(*c.Lat*200)/200, math.Round(*c.Lng*200)/200 // ~500 m
		c.Lat, c.Lng = &lat, &lng
	}
	return &c
}

// ---------- public ----------

// GET /config → commission rates and the lists the app needs.
func (s *Server) publicConfig(w http.ResponseWriter, r *http.Request) {
	st, err := s.loadSettings(r.Context())
	// dev_mode: the test server shows demo sign-in buttons; production hides them.
	ok(w, map[string]any{"owner_commission_pct": st.OwnerPct, "tenant_commission_pct": st.TenantPct, "dev_mode": s.cfg.DevMode}, err)
}

// GET /apartments?area=&types=&beds=&baths=&max_rent=&min_sqm=&furnishing=&kitchen=&amenities=&pay_every=&min_contract_months=
// &available=now|month&suits=&pets=1&address_kind=&floors=&sort=newest|rent_asc|rent_desc|largest&limit=&offset=
// Served by the partial "listed" indexes (area/rent, rent, published_at, sqm, amenities GIN).
func (s *Server) browseApartments(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	where := []string{"a.status = 'listed'"}
	args := []any{}
	arg := func(v any) string { args = append(args, v); return "$" + strconv.Itoa(len(args)) }
	list := func(k string) []string {
		out := []string{}
		for _, v := range strings.Split(q.Get(k), ",") {
			if v = strings.TrimSpace(v); v != "" {
				out = append(out, v)
			}
		}
		return out
	}
	if v := q.Get("area"); v != "" {
		where = append(where, "a.area_short = "+arg(v))
	}
	if v := list("types"); len(v) > 0 {
		where = append(where, "a.unit_type = ANY("+arg(v)+")")
	}
	if v := list("address_kind"); len(v) > 0 {
		where = append(where, "a.address_kind = ANY("+arg(v)+")")
	}
	if v, _ := strconv.Atoi(q.Get("min_sqm")); v > 0 {
		where = append(where, "a.sqm >= "+arg(v))
	}
	if v := list("floors"); len(v) > 0 {
		parts := []string{}
		for _, f := range v {
			switch f {
			case "Ground floor":
				parts = append(parts, "COALESCE(a.floor,0) = 0")
			case "1st to 5th":
				parts = append(parts, "a.floor BETWEEN 1 AND 5")
			case "6th and up":
				parts = append(parts, "a.floor >= 6")
			}
		}
		if len(parts) > 0 {
			where = append(where, "("+strings.Join(parts, " OR ")+")")
		}
	}
	if v := list("beds"); len(v) > 0 {
		parts := []string{}
		for _, b := range v {
			if b == "4+" {
				parts = append(parts, "a.beds >= 4")
			} else if n, err := strconv.Atoi(b); err == nil {
				parts = append(parts, "a.beds = "+arg(n))
			}
		}
		if len(parts) > 0 {
			where = append(where, "("+strings.Join(parts, " OR ")+")")
		}
	}
	if v, _ := strconv.Atoi(strings.TrimSuffix(q.Get("baths"), "+")); v > 0 {
		where = append(where, "a.baths >= "+arg(v))
	}
	if v := list("furnishing"); len(v) > 0 {
		where = append(where, "a.furnishing = ANY("+arg(v)+")")
	}
	if v := list("kitchen"); len(v) > 0 {
		where = append(where, "a.kitchen = ANY("+arg(v)+")")
	}
	if v := list("amenities"); len(v) > 0 {
		where = append(where, "a.amenities @> "+arg(v))
	}
	if v, _ := strconv.Atoi(q.Get("max_rent")); v > 0 {
		where = append(where, "a.rent <= "+arg(v))
	}
	if v, _ := strconv.Atoi(q.Get("min_contract_months")); v > 0 {
		where = append(where, `CASE a.min_contract WHEN '6 months' THEN 6 WHEN '1 year' THEN 12 WHEN '2 years' THEN 24 WHEN '3 years' THEN 36 ELSE 12 END <= `+arg(v))
	}
	if v := list("pay_every"); len(v) > 0 {
		where = append(where, "a.pay_every = ANY("+arg(v)+")")
	}
	switch q.Get("available") {
	case "now":
		where = append(where, "COALESCE(a.available_from, current_date) <= current_date")
	case "month":
		where = append(where, "COALESCE(a.available_from, current_date) <= current_date + interval '1 month'")
	}
	if v := list("suits"); len(v) > 0 {
		where = append(where, "a.suits && "+arg(v))
	}
	if q.Get("pets") == "1" {
		where = append(where, "a.pets")
	}
	order := map[string]string{"rent_asc": "a.rent ASC NULLS LAST", "rent_desc": "a.rent DESC NULLS LAST", "largest": "a.sqm DESC NULLS LAST"}[q.Get("sort")]
	if order == "" {
		order = "a.published_at DESC NULLS LAST"
	}
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 60 {
		limit = 20
	}
	offset, _ := strconv.Atoi(q.Get("offset"))
	ctx := r.Context()
	var total int
	if err := s.db.QueryRow(ctx, `SELECT count(*) FROM apartments a WHERE `+strings.Join(where, " AND "), args...).Scan(&total); err != nil {
		writeErr(w, err)
		return
	}
	apts, err := scanApts(s.db.Query(ctx, `SELECT `+aptCols+` FROM apartments a WHERE `+strings.Join(where, " AND ")+
		` ORDER BY `+order+` LIMIT `+arg(limit)+` OFFSET `+arg(max(offset, 0)), args...))
	if err != nil {
		writeErr(w, err)
		return
	}
	out := make([]*Apartment, len(apts))
	for i, a := range apts {
		out[i] = a.publicView()
	}
	writeJSON(w, 200, map[string]any{"items": out, "total": total})
}

// GET /apartments/{id} → the apartment page for tenants (and guests): photos, facts, terms, the broker,
// the move-in costs, and for a signed-in tenant whether it's saved and their open visit.
func (s *Server) getApartment(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	a, err := s.loadApt(ctx, r.PathValue("id"))
	if err != nil || a.Status == "draft" {
		writeErr(w, errNotFound())
		return
	}
	if u == nil || (u.ID != a.OwnerID && (a.BrokerID == nil || u.ID != *a.BrokerID)) { // the owner previewing his ad isn't a view
		_, _ = s.db.Exec(ctx, `UPDATE apartments SET views=views+1 WHERE id=$1`, a.ID)
	}
	out := map[string]any{"apartment": a.publicView()}
	if a.BrokerID != nil {
		if b, err := s.loadUser(ctx, *a.BrokerID); err == nil {
			out["broker"] = map[string]string{"id": b.ID, "name": b.Name}
		}
	}
	out["move_in"] = moveInCosts(a)
	if u != nil && u.Role == "tenant" {
		var saved bool // saved_apartments_pkey
		_ = s.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM saved_apartments WHERE tenant_id=$1 AND apartment_id=$2)`, u.ID, a.ID).Scan(&saved)
		out["saved"] = saved
		v, err := scanVisit(s.db.QueryRow(ctx, `SELECT `+visitCols+` FROM visits v WHERE v.apartment_id=$1 AND v.tenant_id=$2 AND v.status IN ('new','confirmed')`, a.ID, u.ID)) // visits_one_open_idx
		if err == nil {
			out["my_visit"] = v
			if v.Status == "confirmed" { // after a confirmed visit the tenant gets the address and the broker's phone
				out["apartment"] = a
				if b, ok := out["broker"].(map[string]string); ok && a.BrokerID != nil {
					if bu, err := s.loadUser(ctx, *a.BrokerID); err == nil {
						b["phone"] = bu.Phone
					}
				}
			}
		}
	}
	writeJSON(w, 200, out)
}

var monthsPerPayment = map[string]int{"Monthly": 1, "Every 3 months": 3, "Every 6 months": 6, "Yearly": 12}

// moveInCosts: first payment + deposit + Shaqah's tenant commission (a % of a full year's rent, the apartment's own rate).
func moveInCosts(a *Apartment) map[string]any {
	tenantPct := a.TenantCommissionPct
	rent := 0
	if a.Rent != nil {
		rent = *a.Rent
	}
	n := monthsPerPayment[a.PayEvery]
	if n == 0 {
		n = 1
	}
	first, deposit := rent*n, rent*a.DepositMonths
	commission := int(math.Round(float64(rent*12) * tenantPct / 100))
	return map[string]any{"rent": rent, "first_months": n, "first": first, "deposit": deposit, "commission_pct": tenantPct,
		"commission": commission, "total": first + deposit + commission}
}

// POST /uploads (multipart "file") → {url}
func (s *Server) upload(w http.ResponseWriter, r *http.Request, _ *User) {
	r.Body = http.MaxBytesReader(w, r.Body, 25<<20)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeErr(w, errBadRequest("Upload a file in the 'file' field (max 25 MB)"))
		return
	}
	f, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, errBadRequest("Upload a file in the 'file' field"))
		return
	}
	defer f.Close()
	ext := strings.ToLower(filepath.Ext(hdr.Filename))
	if !map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".webp": true, ".heic": true, ".pdf": true}[ext] {
		writeErr(w, errBadRequest("Upload a photo or a PDF"))
		return
	}
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	name := hex.EncodeToString(b) + ext
	if err := s.files.Put(r.Context(), name, f, hdr.Size); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 201, map[string]string{"url": "/uploads/" + name, "name": hdr.Filename})
}

// ---------- owner: the listing flow ----------

type aptInput struct {
	UnitType      string   `json:"unit_type"`
	AreaName      string   `json:"area_name"`
	AreaShort     string   `json:"area_short"`
	AddressKind   string   `json:"address_kind"`
	Address       string   `json:"address"`
	Lat           *float64 `json:"lat"`
	Lng           *float64 `json:"lng"`
	Sqm           *int     `json:"sqm"`
	Floor         *int     `json:"floor"`
	Beds          int      `json:"beds"`
	Baths         int      `json:"baths"`
	Receptions    int      `json:"receptions"`
	Balconies     int      `json:"balconies"`
	Furnishing    string   `json:"furnishing"`
	Kitchen       string   `json:"kitchen"`
	Amenities     []string `json:"amenities"`
	Rent          *int     `json:"rent"`
	DepositMonths int      `json:"deposit_months"`
	MinContract   string   `json:"min_contract"`
	PayEvery      string   `json:"pay_every"`
	AvailableFrom string   `json:"available_from"`
	Suits         []string `json:"suits"`
	Pets          bool     `json:"pets"`
	Description   string   `json:"description"`
	Photos        []string `json:"photos"`
}

func (in *aptInput) clean() error {
	nz := func(v []string) []string {
		if v == nil {
			return []string{}
		}
		return v
	}
	in.Amenities, in.Suits, in.Photos = nz(in.Amenities), nz(in.Suits), nz(in.Photos)
	// Counts start at 0 in the listing form; publishing needs at least one bedroom and one bathroom.
	in.Beds, in.Baths, in.Receptions, in.Balconies = max(in.Beds, 0), max(in.Baths, 0), max(in.Receptions, 0), max(in.Balconies, 0)
	if in.DepositMonths < 0 || in.DepositMonths > 12 {
		return errBadRequest("Deposit must be between 0 and 12 months")
	}
	if in.Rent != nil && *in.Rent < 0 {
		return errBadRequest("Rent can't be negative")
	}
	if len(in.Photos) > 30 {
		return errBadRequest("At most 30 photos")
	}
	// No defaults: the owner picks minimum contract, payment schedule and start date; publishing checks them.
	if in.AvailableFrom != "" {
		if _, err := time.Parse("2006-01-02", in.AvailableFrom); err != nil {
			return errBadRequest("Available from must be a date (YYYY-MM-DD)")
		}
	}
	return nil
}

// missingForPublish lists what the owner still has to add (the listing flow's required answers).
func (a *Apartment) missingForPublish() []string {
	m := []string{}
	add := func(cond bool, s string) {
		if cond {
			m = append(m, s)
		}
	}
	add(a.UnitType == "", "apartment type")
	add(a.AreaName == "", "city / area")
	add(strings.TrimSpace(a.Address) == "", "address")
	add(a.Lat == nil || a.Lng == nil, "location on the map")
	add(a.Sqm == nil || *a.Sqm <= 0, "area in m²")
	add(a.Beds < 1, "number of bedrooms")
	add(a.Baths < 1, "number of bathrooms")
	add(a.Furnishing == "", "furnishing")
	add(a.Rent == nil || *a.Rent < 1000, "monthly rent")
	add(a.DepositMonths < 1, "deposit")
	add(a.MinContract == "", "minimum contract")
	add(a.PayEvery == "", "rent paid")
	add(a.AvailableFrom == "", "available from")
	add(len(a.Photos) < 3, "at least 3 photos")
	return m
}

const aptWrite = `unit_type=$2, area_name=$3, area_short=$4, address_kind=$5, address=$6, lat=$7, lng=$8, sqm=$9, floor=$10, beds=$11,
	baths=$12, receptions=$13, balconies=$14, furnishing=$15, kitchen=$16, amenities=$17, rent=$18, deposit_months=$19, min_contract=$20,
	pay_every=$21, available_from=NULLIF($22,'')::date, suits=$23, pets=$24, description=$25, photos=$26`

func (in *aptInput) args(first string) []any {
	return []any{first, in.UnitType, in.AreaName, in.AreaShort, in.AddressKind, strings.TrimSpace(in.Address), in.Lat, in.Lng, in.Sqm, in.Floor,
		in.Beds, in.Baths, in.Receptions, in.Balconies, in.Furnishing, in.Kitchen, in.Amenities, in.Rent, in.DepositMonths, in.MinContract,
		in.PayEvery, in.AvailableFrom, in.Suits, in.Pets, strings.TrimSpace(in.Description), in.Photos}
}

// POST /owner/apartments → a new draft (each "Next" in the flow saves with PUT).
func (s *Server) createApartment(w http.ResponseWriter, r *http.Request, u *User) {
	var in aptInput
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if err := in.clean(); err != nil {
		writeErr(w, err)
		return
	}
	var id string
	err := s.db.QueryRow(r.Context(), `INSERT INTO apartments(owner_id) VALUES ($1) RETURNING id::text`, u.ID).Scan(&id)
	if err == nil {
		_, err = s.db.Exec(r.Context(), `UPDATE apartments SET `+aptWrite+` WHERE id=$1`, in.args(id)...)
	}
	if err != nil {
		writeErr(w, err)
		return
	}
	a, err := s.loadApt(r.Context(), id)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 201, a)
}

// PUT /owner/apartments/{id}
func (s *Server) updateApartment(w http.ResponseWriter, r *http.Request, u *User) {
	var in aptInput
	if err := readJSON(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	if err := in.clean(); err != nil {
		writeErr(w, err)
		return
	}
	tag, err := s.db.Exec(r.Context(), `UPDATE apartments SET `+aptWrite+`, updated_at=now() WHERE id=$1 AND owner_id=$27`, append(in.args(r.PathValue("id")), u.ID)...)
	if err == nil && tag.RowsAffected() == 0 {
		err = errNotFound()
	}
	if err != nil {
		writeErr(w, err)
		return
	}
	a, err := s.loadApt(r.Context(), r.PathValue("id"))
	ok(w, a, err)
}

func (s *Server) ownedApt(ctx context.Context, id string, u *User) (*Apartment, error) {
	a, err := s.loadApt(ctx, id)
	if err != nil || a.OwnerID != u.ID {
		return nil, errNotFound()
	}
	return a, nil
}

// POST /owner/apartments/{id}/publish: a complete draft (or a paused one) goes to the admins for a broker,
// or straight back to listed when it already has one.
func (s *Server) publishApartment(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	a, err := s.ownedApt(ctx, r.PathValue("id"), u)
	if err != nil {
		writeErr(w, err)
		return
	}
	if a.Status != "draft" && a.Status != "paused" {
		writeErr(w, errConflict("This apartment is already published"))
		return
	}
	if m := a.missingForPublish(); len(m) > 0 {
		writeErr(w, errBadRequest("Please add: "+strings.Join(m, ", ")))
		return
	}
	// Live for tenants right away; until the admin assigns a property manager, visit requests wait (admins are told).
	if _, err := s.db.Exec(ctx, `UPDATE apartments SET status='listed', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1`, a.ID); err != nil {
		writeErr(w, err)
		return
	}
	if a.BrokerID == nil {
		s.emit(ctx, Event{Key: EvPublished, To: map[string]string{"owner": u.ID, "admin": "*"},
			Args: map[string]string{"apartment": a.title(), "owner": u.Name}, Apt: a.ID})
	}
	a, err = s.loadApt(ctx, a.ID)
	ok(w, a, err)
}

// POST /owner/apartments/{id}/pause
func (s *Server) pauseApartment(w http.ResponseWriter, r *http.Request, u *User) {
	tag, err := s.db.Exec(r.Context(), `UPDATE apartments SET status='paused', updated_at=now() WHERE id=$1 AND owner_id=$2 AND status='listed'`, r.PathValue("id"), u.ID)
	if err == nil && tag.RowsAffected() == 0 {
		err = errConflict("Only a listed apartment can be paused")
	}
	if err != nil {
		writeErr(w, err)
		return
	}
	a, err := s.loadApt(r.Context(), r.PathValue("id"))
	ok(w, a, err)
}

// ---------- tenant: saved ----------

// GET /me/saved — saved_tenant_new_idx
func (s *Server) mySaved(w http.ResponseWriter, r *http.Request, u *User) {
	limit, offset := pageOf(r)
	apts, err := scanApts(s.db.Query(r.Context(), `SELECT `+aptCols+` FROM saved_apartments sv JOIN apartments a ON a.id=sv.apartment_id
		WHERE sv.tenant_id=$1 AND a.status <> 'draft' ORDER BY sv.created_at DESC LIMIT $2 OFFSET $3`, u.ID, limit, offset))
	for i, a := range apts {
		apts[i] = a.publicView()
	}
	ok(w, apts, err)
}

// GET /me/saved/ids → every saved apartment id, for the heart buttons (saved_apartments_pkey).
func (s *Server) mySavedIDs(w http.ResponseWriter, r *http.Request, u *User) {
	rows, err := s.db.Query(r.Context(), `SELECT apartment_id::text FROM saved_apartments WHERE tenant_id=$1`, u.ID)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	writeJSON(w, 200, ids)
}

func (s *Server) saveApartment(w http.ResponseWriter, r *http.Request, u *User) {
	_, err := s.db.Exec(r.Context(), `INSERT INTO saved_apartments(tenant_id, apartment_id) SELECT $1, id FROM apartments WHERE id=$2 AND status <> 'draft'
		ON CONFLICT DO NOTHING`, u.ID, r.PathValue("id"))
	ok(w, map[string]bool{"saved": true}, err)
}

func (s *Server) unsaveApartment(w http.ResponseWriter, r *http.Request, u *User) {
	_, err := s.db.Exec(r.Context(), `DELETE FROM saved_apartments WHERE tenant_id=$1 AND apartment_id=$2`, u.ID, r.PathValue("id"))
	ok(w, map[string]bool{"saved": false}, err)
}
