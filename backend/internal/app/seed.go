package app

import (
	"bytes"
	"context"
	"embed"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
)

// Setup prepares an empty or existing database: email rules for every event, and the demo data when asked.
func (s *Server) Setup(ctx context.Context) error {
	if err := s.ensureEmailRules(ctx); err != nil {
		return err
	}
	if err := s.ensureSampleFiles(ctx); err != nil {
		return err
	}
	if !s.cfg.SeedDemoData {
		return nil
	}
	var n int
	if err := s.db.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&n); err != nil || n > 0 {
		return err
	}
	slog.Info("seeding demo data")
	return s.tx(ctx, seed)
}

// seed mirrors the webapp's demo data (webapp/src/mock/seed.ts); dates are relative to today.
func seed(t pgx.Tx) error {
	ctx := context.Background()
	today := time.Now()
	day := func(d int) string { return today.AddDate(0, 0, d).Format("2006-01-02") }
	monthStart := func(m int) string {
		f := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, m, 0)
		return f.Format("2006-01-02")
	}
	ids := map[string]string{}
	exec := func(q string, args ...any) error {
		_, err := t.Exec(ctx, q, args...)
		return err
	}
	one := func(key, q string, args ...any) error {
		var id string
		if err := t.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			return fmt.Errorf("seed %s: %w", key, err)
		}
		ids[key] = id
		return nil
	}

	users := []struct{ key, name, email, phone, role string }{
		{"o1", "Ahmed Mansour", "ahmed@example.com", "01001234567", "owner"},
		{"o2", "Mona Adel", "mona@example.com", "01112345678", "owner"},
		{"t1", "Sara Hassan", "sara@example.com", "01223456789", "tenant"},
		{"t2", "Omar Khaled", "omar@example.com", "01034567890", "tenant"},
		{"t3", "Youssef Nabil", "youssef@example.com", "01545678901", "tenant"},
		{"t4", "Nadia Fathy", "nadia@example.com", "01276543210", "tenant"},
		{"t5", "Mahmoud Saeed", "mahmoud@example.com", "01098765432", "tenant"},
		{"b1", "Karim Fawzy", "karim@example.com", "01056789012", "broker"},
		{"b2", "Nour El Sherif", "nour@example.com", "01167890123", "broker"},
		{"admin", "Shaqah Admin", "admin@example.com", "01000000000", "admin"},
	}
	for _, u := range users {
		if err := one(u.key, `INSERT INTO users(email, name, phone, role, terms_accepted_at) VALUES ($1,$2,$3,$4,now()) RETURNING id::text`, u.email, u.name, u.phone, u.role); err != nil {
			return err
		}
	}

	P := map[string]string{"modern": "/uploads/sample-modern.jpg", "minimal": "/uploads/sample-minimal.jpg", "japandi": "/uploads/sample-japandi.jpg",
		"classic": "/uploads/sample-neo_classic.jpg", "after": "/uploads/sample-welcome_after.jpg"}
	type apt struct {
		key, owner, broker, status, unitType, area, short, kind, addr string
		lat, lng                                                      float64
		sqm, floor, beds, baths, rec, balc                            int
		furn, kitchen                                                 string
		amen                                                          []string
		rent, dep                                                     int
		minC, pay                                                     string
		avail                                                         int
		suits                                                         []string
		desc                                                          string
		photos                                                        []string
		created, views                                                int
	}
	apts := []apt{
		{"a1", "o1", "b1", "listed", "Apartment", "New Cairo · Fifth Settlement", "New Cairo", "Compound", "Mivida, building 14", 30.0074, 31.4913, 165, 3, 3, 2, 1, 2,
			"Semi-furnished", "Fitted kitchen", []string{"Air conditioning", "Elevator", "Parking", "Security", "Natural gas", "Garden view", "Pool"}, 28000, 2, "1 year", "Monthly", 10,
			[]string{"Families", "Expats"}, "Bright corner apartment overlooking the gardens, five minutes from the AUC gate. New kitchen and two covered parking spots.",
			[]string{P["modern"], P["minimal"], P["japandi"], P["after"]}, -12, 214},
		{"a2", "o1", "b1", "rented", "Apartment", "Maadi", "Maadi", "Street", "Road 9, building 22", 29.96, 31.257, 130, 5, 2, 2, 1, 1,
			"Furnished", "Fitted kitchen", []string{"Air conditioning", "Elevator", "Internet", "Near metro", "Water heater"}, 22000, 2, "1 year", "Monthly", -180,
			[]string{"Professionals", "Expats"}, "Fully furnished two-bedroom on Road 9, steps from cafés and the metro.", []string{P["japandi"], P["modern"], P["after"]}, -200, 388},
		{"a3", "o1", "b2", "rented", "Studio", "Zamalek", "Zamalek", "Street", "26th of July St, building 8", 30.061, 31.219, 70, 7, 1, 1, 0, 1,
			"Furnished", "Fitted kitchen", []string{"Air conditioning", "Elevator", "Internet", "Balcony"}, 16500, 2, "1 year", "Monthly", -330,
			[]string{"Professionals", "Students"}, "Nile-view studio in the heart of Zamalek.", []string{P["minimal"], P["classic"]}, -340, 512},
		{"a4", "o1", "", "listed", "Duplex", "Sheikh Zayed City", "Sheikh Zayed", "Compound", "Allegria, villa 41", 30.039, 30.985, 240, 1, 4, 3, 2, 2,
			"Unfurnished", "Fitted kitchen", []string{"Parking", "Security", "Pool", "Gym", "Garden view"}, 45000, 3, "2 years", "Monthly", 20,
			[]string{"Families"}, "Duplex with a private garden in Allegria.", []string{P["classic"], P["after"], P["modern"]}, -1, 0},
		{"a5", "o2", "b2", "listed", "Apartment", "Madinaty", "Madinaty", "Compound", "B12, group 63", 30.107, 31.639, 120, 2, 2, 1, 1, 1,
			"Unfurnished", "Fitted kitchen", []string{"Natural gas", "Security", "Garden view", "Parking"}, 14000, 2, "1 year", "Every 3 months", 0,
			[]string{"Families"}, "Quiet two-bedroom facing a green park, near the Open Air Mall.", []string{P["after"], P["japandi"], P["minimal"]}, -6, 97},
		{"a6", "o2", "b1", "listed", "Apartment", "Heliopolis (Masr El Gedida)", "Heliopolis", "Street", "El Merghany St, building 101", 30.091, 31.322, 180, 4, 3, 2, 2, 1,
			"Semi-furnished", "Fitted kitchen", []string{"Air conditioning", "Elevator", "Natural gas", "Near metro", "Water heater"}, 25000, 2, "1 year", "Monthly", 5,
			[]string{"Families", "Professionals"}, "Classic Heliopolis apartment with high ceilings, renovated bathrooms and a new kitchen.", []string{P["classic"], P["modern"], P["japandi"]}, -20, 301},
		{"a7", "o2", "b2", "listed", "Serviced apartment", "Mohandessin", "Mohandessin", "Street", "Shehab St, building 30", 30.056, 31.2, 95, 9, 1, 1, 1, 1,
			"Furnished", "Fitted kitchen", []string{"Air conditioning", "Elevator", "Internet", "Security", "Gym"}, 19000, 1, "6 months", "Monthly", 3,
			[]string{"Professionals", "Expats"}, "One-bedroom serviced apartment with weekly cleaning and fast internet.", []string{P["minimal"], P["after"]}, -9, 156},
		{"a8", "o1", "", "draft", "Penthouse", "New Cairo · El Narges", "New Cairo", "Compound", "El Narges 3, building 5", 30.033, 31.443, 200, 6, 3, 3, 1, 1,
			"", "Fitted kitchen", []string{}, 0, 2, "1 year", "Monthly", 0, []string{}, "", []string{}, -2, 0},
	}
	for _, a := range apts {
		var broker, rent, avail, published any
		if a.broker != "" {
			broker = ids[a.broker]
		}
		if a.rent > 0 {
			rent = a.rent
		}
		if a.status != "draft" {
			avail = day(a.avail)
			published = today.AddDate(0, 0, a.created)
		}
		if err := one(a.key, `INSERT INTO apartments(owner_id, broker_id, status, unit_type, area_name, area_short, address_kind, address, lat, lng, sqm, floor,
			beds, baths, receptions, balconies, furnishing, kitchen, amenities, rent, deposit_months, min_contract, pay_every, available_from, suits, description,
			photos, views, published_at, created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30) RETURNING id::text`,
			ids[a.owner], broker, a.status, a.unitType, a.area, a.short, a.kind, a.addr, a.lat, a.lng, a.sqm, a.floor, a.beds, a.baths, a.rec, a.balc,
			a.furn, a.kitchen, a.amen, rent, a.dep, a.minC, a.pay, avail, a.suits, a.desc, a.photos, a.views, published, today.AddDate(0, 0, a.created)); err != nil {
			return err
		}
	}

	visits := []struct {
		key, apt, tenant, date, slot, note, status string
		created                                    int
	}{
		{"v1", "a1", "t1", day(2), "Evening", "Can I bring my husband? We are moving from Alexandria.", "new", 0},
		{"v2", "a1", "t2", day(1), "Morning", "", "confirmed", -2},
		{"v3", "a6", "t3", day(-3), "Afternoon", "Looking for a 1-year contract.", "done", -6},
		{"v4", "a5", "t1", day(3), "Morning", "", "new", -1},
		{"v5", "a7", "t2", day(-5), "Evening", "", "done", -8},
		{"v6", "a1", "t3", day(-7), "Afternoon", "", "done", -10},
		{"v7", "a6", "t4", day(1), "Evening", "We are a family of four, moving in February.", "new", -2},
		{"v8", "a1", "t5", day(-6), "Morning", "", "done", -8},
	}
	for _, v := range visits {
		if err := one(v.key, `INSERT INTO visits(apartment_id, tenant_id, date, slot, note, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id::text`,
			ids[v.apt], ids[v.tenant], v.date, v.slot, v.note, v.status, today.AddDate(0, 0, v.created)); err != nil {
			return err
		}
	}

	type note struct {
		d    int
		text string
	}
	opps := []struct {
		key, apt, broker, tenant, visit, stage string
		offer                                  int
		lost                                   string
		updated, created                       int
		notes                                  []note
	}{
		{"op1", "a1", "b1", "t2", "v2", "Visit scheduled", 0, "", -2, -2, []note{{-2, "Called Omar, confirmed tomorrow morning."}}},
		{"op2", "a6", "b1", "t3", "v3", "Negotiating", 23000, "", -1, -6, []note{{-3, "Visited with his wife. They liked the kitchen and the location."},
			{-1, "Owner accepted EGP 23,000 for a 2-year contract. Preparing the contract."}}},
		{"op3", "a7", "b2", "t2", "v5", "Negotiating", 19000, "", -4, -8, []note{{-4, "Agreed on full price. Drafting the contract."}}},
		{"op4", "a1", "b1", "t3", "v6", "Lost", 22000, "Budget too low; took a cheaper apartment in El Rehab.", -5, -10, []note{{-7, "Liked it but wants to pay EGP 22,000 at most."}}},
		{"op5", "a1", "b1", "t5", "v8", "Visited", 0, "", -5, -8, []note{{-5, "Liked it. Said he would call back after checking with his family."}}},
	}
	for _, o := range opps {
		var offer, lostAt any
		if o.offer > 0 {
			offer = o.offer
		}
		if o.lost != "" {
			lostAt = today.AddDate(0, 0, o.updated)
		}
		if err := one(o.key, `INSERT INTO opportunities(apartment_id, broker_id, tenant_id, visit_id, stage, offered_rent, lost_reason, lost_at, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id::text`, ids[o.apt], ids[o.broker], ids[o.tenant], ids[o.visit], o.stage, offer, o.lost, lostAt,
			today.AddDate(0, 0, o.created), today.AddDate(0, 0, o.updated)); err != nil {
			return err
		}
		for _, n := range o.notes {
			if err := exec(`INSERT INTO opportunity_notes(opportunity_id, author_id, body, created_at) VALUES ($1,$2,$3,$4)`, ids[o.key], ids[o.broker], n.text, today.AddDate(0, 0, n.d)); err != nil {
				return err
			}
		}
	}

	// Active leases: Hany (no account) in Maadi, Sara in Zamalek with last month late.
	type lease struct {
		key, apt, owner, tenant, broker, name, phone, start string
		months, rent, payDay                                int
		inc                                                 float64
		file                                                string
	}
	for _, l := range []lease{
		{"c1", "a2", "o1", "", "b1", "Hany Samir", "01011122233", monthStart(-6), 12, 22000, 1, 10, "Lease-Maadi-Road9.pdf"},
		{"c2", "a3", "o1", "t1", "b2", "Sara Hassan", "01223456789", monthStart(-11), 12, 16500, 5, 7, "Lease-Zamalek-Studio.pdf"},
	} {
		var tenant any
		if l.tenant != "" {
			tenant = ids[l.tenant]
		}
		if err := one(l.key, `INSERT INTO contracts(apartment_id, owner_id, tenant_id, broker_id, status, tenant_name, tenant_phone, landlord_name, start_date, months, rent,
			deposit, pay_day, increase_pct, file_name, owner_commission_pct, tenant_commission_pct, owner_commission, tenant_commission, activated_at)
			VALUES ($1,$2,$3,$4,'active',$5,$6,(SELECT name FROM users WHERE id=$2),$7,$8,$9,$9*2,$10,$11,$12,0,2.5,0,round($9*12*0.025),now()) RETURNING id::text`,
			ids[l.apt], ids[l.owner], tenant, ids[l.broker], l.name, l.phone, l.start, l.months, l.rent, l.payDay, l.inc, l.file); err != nil {
			return err
		}
		if err := exec(`INSERT INTO rent_payments(contract_id, due_date, amount, paid_at, method)
			SELECT $1, d, $2, CASE WHEN d < current_date THEN d END, CASE WHEN d < current_date THEN CASE WHEN g % 2 = 1 THEN 'InstaPay' ELSE 'Bank transfer' END ELSE '' END
			FROM (SELECT g, (date_trunc('month', $3::date) + make_interval(months => g) + make_interval(days => $4 - 1))::date AS d FROM generate_series(0, $5 - 1) g) x`,
			ids[l.key], l.rent, l.start, l.payDay, l.months); err != nil {
			return err
		}
	}
	// Sara's last month is late; Hany paid next month early and sent proof waiting for Ahmed.
	if err := exec(`UPDATE rent_payments SET paid_at=NULL, method='' WHERE contract_id=$1 AND due_date = (date_trunc('month', current_date) - interval '1 month' + interval '4 days')::date`, ids["c2"]); err != nil {
		return err
	}
	var claimID string
	if err := t.QueryRow(ctx, `UPDATE rent_payments SET claim_method='InstaPay', claim_note='Paid early because I travel next week.', claim_at=now() - interval '1 day'
		WHERE id = (SELECT id FROM rent_payments WHERE contract_id=$1 AND paid_at IS NULL ORDER BY due_date LIMIT 1) RETURNING id::text`, ids["c1"]).Scan(&claimID); err != nil {
		return err
	}
	if err := exec(`INSERT INTO payment_files(payment_id, name, url) VALUES ($1,'instapay-receipt.jpg','/uploads/sample-receipt.svg')`, claimID); err != nil {
		return err
	}

	// Drafts: Omar's (sent to Mona), Youssef's (still with Karim).
	if err := one("c3", `INSERT INTO contracts(apartment_id, owner_id, tenant_id, broker_id, opportunity_id, tenant_name, tenant_phone, tenant_id_no, tenant_address,
		landlord_name, unit_desc, start_date, months, rent, deposit, utilities, sent_to_owner, updated_by)
		VALUES ($1,$2,$3,$4,$5,'Omar Khaled','01034567890','29001010101234','15 شارع عباس العقاد، مدينة نصر، القاهرة','Mona Adel',
		'شقة رقم 92، الدور التاسع، عمارة 30، شارع شهاب، المهندسين، الجيزة',$6,12,19000,19000,'{Electricity,Water,Gas,Internet}',TRUE,$4) RETURNING id::text`,
		ids["a7"], ids["o2"], ids["t2"], ids["b2"], ids["op3"], monthStart(1)); err != nil {
		return err
	}
	for i, it := range []struct {
		name, cond, invoice string
		qty, value          int
	}{{"Split air conditioner 1.5 HP", "New", "invoice-ac.pdf", 2, 26000}, {"Refrigerator", "Good", "", 1, 24000}, {"Bedroom set", "Good", "", 1, 45000},
		{"Sofa and armchairs", "Good", "invoice-living.jpg", 1, 30000}} {
		if err := exec(`INSERT INTO inventory_items(contract_id, position, name, qty, condition, value, invoice_name) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
			ids["c3"], i, it.name, it.qty, it.cond, it.value, it.invoice); err != nil {
			return err
		}
	}
	if err := one("c4", `INSERT INTO contracts(apartment_id, owner_id, tenant_id, broker_id, opportunity_id, tenant_name, tenant_phone, landlord_name, unit_desc,
		start_date, months, rent, deposit, utilities, updated_by, created_at)
		VALUES ($1,$2,$3,$4,$5,'Youssef Nabil','01545678901','Mona Adel','عمارة 101، شارع الميرغني، مصر الجديدة، الدور الرابع',$6,24,23000,46000,
		'{Electricity,Water,Gas}',$4, now() - interval '1 day') RETURNING id::text`, ids["a6"], ids["o2"], ids["t3"], ids["b1"], ids["op2"], monthStart(1)); err != nil {
		return err
	}
	if err := exec(`INSERT INTO inventory_items(contract_id, position, name, qty, condition, value) VALUES ($1,0,'Split air conditioner 1.5 HP',3,'Good',26000)`, ids["c4"]); err != nil {
		return err
	}
	return exec(`INSERT INTO saved_apartments(tenant_id, apartment_id) VALUES ($1,$2),($1,$3)`, ids["t1"], ids["a1"], ids["a6"])
}

// Sample photos (demo listings and the site's landing pages) live with the uploads, in S3 or on disk,
// not inside the web app. They're copied into the store once; the settings row remembers it.
//
//go:embed samplefiles/*
var sampleFiles embed.FS

func (s *Server) ensureSampleFiles(ctx context.Context) error {
	const key = "sample_files_v1"
	var done bool
	_ = s.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM settings WHERE key=$1)`, key).Scan(&done)
	if done {
		return nil
	}
	entries, err := sampleFiles.ReadDir("samplefiles")
	if err != nil {
		return err
	}
	for _, e := range entries {
		b, err := sampleFiles.ReadFile("samplefiles/" + e.Name())
		if err != nil {
			return err
		}
		if err := s.files.Put(ctx, e.Name(), bytes.NewReader(b), int64(len(b))); err != nil {
			return fmt.Errorf("sample file %s: %w", e.Name(), err)
		}
	}
	_, err = s.db.Exec(ctx, `INSERT INTO settings(key, value) VALUES ($1, 'true') ON CONFLICT (key) DO NOTHING`, key)
	slog.Info("sample files stored", "count", len(entries))
	return err
}
