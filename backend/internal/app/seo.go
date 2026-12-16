package app

// Search engines and link previews (Google, WhatsApp, Facebook) read the HTML the server sends, before any JavaScript.
// nginx serves the app's index.html through SSI and asks these endpoints for each page's <head> tags and a plain
// HTML version of the page, so every public page arrives with its own Arabic title, description, share preview,
// structured data and content. React replaces the plain content once it starts.
//
//	GET /seo/head/{path...}  title, description, canonical, Open Graph, JSON-LD
//	GET /seo/body/{path...}  heading, intro, apartments and links
//	GET /sitemap.xml, GET /robots.txt

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const siteNameAr = "شقة Shaqah"

var (
	unitTypeAr   = map[string]string{"Apartment": "شقة", "Studio": "استوديو", "Duplex": "دوبلكس", "Penthouse": "بنتهاوس", "Roof apartment": "روف", "Serviced apartment": "شقة فندقية"}
	furnishingAr = map[string]string{"Furnished": "مفروشة", "Semi-furnished": "نص فرش", "Unfurnished": "على البلاط"}
	// Furnishing in the address of an area page: /rent/new-cairo/furnished.
	furnishingSlugs = []struct{ Slug, Value, Ar string }{{"furnished", "Furnished", "مفروشة"}, {"semi-furnished", "Semi-furnished", "نص فرش"}, {"unfurnished", "Unfurnished", "على البلاط"}}
)

type seoLink struct{ Href, Text, Sub string }

type seoPage struct {
	Title, Desc, Path, Image string
	NoIndex                  bool
	LD                       []any
	Crumbs                   []seoLink // breadcrumbs after the home page
	H1, Intro                string
	Facts                    []string  // short lines under the heading (apartment page)
	Listings                 []seoLink // apartments
	ListTitle                string
	Links                    []seoLink // other pages worth following (areas)
	LinksTitle               string
	Photo                    string
}

type seoCached struct {
	p  *seoPage
	at time.Time
}

var seoCache sync.Map // path+query → seoCached, for a minute: head and body of one page view share one build

func (s *Server) base() string { return strings.TrimRight(s.cfg.PublicURL, "/") }

func (s *Server) abs(p string) string {
	if strings.HasPrefix(p, "http://") || strings.HasPrefix(p, "https://") {
		return p
	}
	return s.base() + p
}

func (s *Server) seoFor(r *http.Request) *seoPage {
	key := r.PathValue("path") + "?" + r.URL.RawQuery
	if c, ok := seoCache.Load(key); ok && time.Since(c.(seoCached).at) < time.Minute {
		return c.(seoCached).p
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	p := s.buildSEO(ctx, strings.Trim(r.PathValue("path"), "/"), r.URL.Query())
	seoCache.Store(key, seoCached{p, time.Now()})
	return p
}

func (s *Server) buildSEO(ctx context.Context, path string, q url.Values) *seoPage {
	parts := strings.Split(path, "/")
	switch {
	case path == "":
		return s.seoHome(ctx)
	case path == "owners":
		return &seoPage{Path: "/owners", Title: "اعرض شقتك للإيجار مجاناً | " + siteNameAr,
			Desc: "اعرض شقتك للإيجار على شقة: بنلاقيلك مستأجر، ونكتب عقد الإيجار حسب القانون المصري، ونتابع الإيجار كل شهر. مدير عقاري يتابع المعاينات بدالك.",
			H1:   "اعرض شقتك للإيجار، واحنا نتولى الباقي", Intro: "مدير عقاري من شقة بيعاين الشقة مع المستأجرين، بيكتب العقد، وبيتابع الإيجار كل شهر."}
	case path == "terms":
		return &seoPage{Path: "/terms", Title: "الشروط والأحكام | " + siteNameAr, Desc: "شروط استخدام منصة شقة لإيجار الشقق في مصر.", H1: "الشروط والأحكام"}
	case path == "privacy":
		return &seoPage{Path: "/privacy", Title: "سياسة الخصوصية | " + siteNameAr, Desc: "إزاي منصة شقة بتجمع بياناتك وبتحميها.", H1: "سياسة الخصوصية"}
	case path == "apartments":
		if a := areaByShort(q.Get("area")); a != nil {
			p := s.seoArea(ctx, a, nil)
			return p
		}
		return s.seoAreasIndex(ctx, "/apartments")
	case len(parts) == 2 && parts[0] == "apartments":
		return s.seoApartment(ctx, parts[1])
	case path == "rent":
		return s.seoAreasIndex(ctx, "/rent")
	case parts[0] == "rent" && len(parts) <= 3:
		a := areaBySlug(parts[1])
		if a == nil {
			break
		}
		if len(parts) == 2 {
			return s.seoArea(ctx, a, nil)
		}
		for i := range furnishingSlugs {
			if furnishingSlugs[i].Slug == parts[2] {
				return s.seoArea(ctx, a, &furnishingSlugs[i])
			}
		}
	}
	// Signed-in pages, sign-in, and anything unknown: the site's name, kept out of search results.
	return &seoPage{Path: "/" + path, Title: siteNameAr + " · شقق للإيجار", Desc: homeDesc, NoIndex: true}
}

const homeDesc = "شقق للإيجار في القاهرة والجيزة: التجمع الخامس، الشيخ زايد، 6 أكتوبر، المعادي، مدينة نصر وغيرها. شقق متراجعة، تكلفة الاستلام واضحة من الأول، وعقد إيجار حسب القانون المصري."

func areaBySlug(slug string) *seoArea {
	for i := range seoAreas {
		if seoAreas[i].Slug == slug {
			return &seoAreas[i]
		}
	}
	return nil
}

func areaByShort(short string) *seoArea {
	for i := range seoAreas {
		if seoAreas[i].Short == short {
			return &seoAreas[i]
		}
	}
	return nil
}

func areaPath(a *seoArea, f string) string {
	if f == "" {
		return "/rent/" + a.Slug
	}
	return "/rent/" + a.Slug + "/" + f
}

// ---------- wording ----------

func num(n int) string {
	s := fmt.Sprint(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func egpAr(n int) string { return num(n) + " ج.م" }

func roomsAr(n int) string {
	switch n {
	case 0:
		return ""
	case 1:
		return "غرفة واحدة"
	case 2:
		return "غرفتين"
	default:
		return fmt.Sprintf("%d غرف", n)
	}
}

func aptNameAr(a *Apartment) string {
	t := unitTypeAr[a.UnitType]
	if t == "" {
		t = "شقة"
	}
	parts := []string{t}
	if f := furnishingAr[a.Furnishing]; f != "" {
		parts = append(parts, f)
	}
	if a.UnitType != "Studio" {
		if r := roomsAr(a.Beds); r != "" {
			parts = append(parts, r)
		}
	}
	return strings.Join(parts, " ")
}

func areaAr(a *Apartment) string {
	if v := seoAreaNamesAr[a.AreaName]; v != "" {
		return v
	}
	if x := areaByShort(a.AreaShort); x != nil {
		return x.Ar
	}
	return a.AreaShort
}

func cut(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)[:n]
	if i := strings.LastIndex(string(r), " "); i > n/2 {
		return string(r)[:i] + "…"
	}
	return string(r) + "…"
}

func (s *Server) aptLink(a *Apartment) seoLink {
	sub := areaAr(a)
	if a.Rent != nil {
		sub += " · " + egpAr(*a.Rent) + " شهرياً"
	}
	return seoLink{Href: "/apartments/" + a.ID, Text: aptNameAr(a) + " للإيجار في " + areaAr(a), Sub: sub}
}

func (s *Server) listed(ctx context.Context, where string, args []any, limit int) []*Apartment {
	rows, err := s.db.Query(ctx, `SELECT `+aptCols+` FROM apartments a WHERE a.status='listed' `+where+fmt.Sprintf(` ORDER BY a.published_at DESC NULLS LAST LIMIT %d`, limit), args...)
	if err != nil {
		return nil
	}
	defer rows.Close()
	var out []*Apartment
	for rows.Next() {
		if a, err := scanApt(rows); err == nil {
			out = append(out, a)
		}
	}
	return out
}

func crumbsLD(s *Server, crumbs []seoLink) map[string]any {
	items := []any{map[string]any{"@type": "ListItem", "position": 1, "name": "الرئيسية", "item": s.base() + "/"}}
	for i, c := range crumbs {
		items = append(items, map[string]any{"@type": "ListItem", "position": i + 2, "name": c.Text, "item": s.abs(c.Href)})
	}
	return map[string]any{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": items}
}

// Area links with how many apartments each has, busiest first; areas with none come last.
func (s *Server) areaLinks(ctx context.Context) []seoLink {
	counts := map[string]int{}
	if rows, err := s.db.Query(ctx, `SELECT area_short, count(*) FROM apartments WHERE status='listed' GROUP BY 1`); err == nil {
		for rows.Next() {
			var a string
			var n int
			if rows.Scan(&a, &n) == nil {
				counts[a] = n
			}
		}
		rows.Close()
	}
	var with, without []seoLink
	for i := range seoAreas {
		a := &seoAreas[i]
		l := seoLink{Href: areaPath(a, ""), Text: "شقق للإيجار في " + a.Ar}
		if n := counts[a.Short]; n > 0 {
			l.Sub = fmt.Sprintf("%d شقة", n)
			with = append(with, l)
		} else {
			without = append(without, l)
		}
	}
	return append(with, without...)
}

// ---------- pages ----------

func (s *Server) seoHome(ctx context.Context) *seoPage {
	p := &seoPage{Path: "/", Title: "شقة | شقق للإيجار في القاهرة والجيزة – مفروشة وعلى البلاط", Desc: homeDesc,
		H1:        "شقق للإيجار في القاهرة والجيزة",
		Intro:     "دوّر على شقة للإيجار في التجمع الخامس، الشيخ زايد، 6 أكتوبر، المعادي، مدينة نصر وكل مناطق القاهرة والجيزة. كل شقة متراجعة من فريق شقة، وتكلفة الاستلام كاملة واضحة من الأول، ومدير عقاري بيرتب المعاينة ويكتب عقد الإيجار حسب القانون المصري.",
		ListTitle: "أحدث الشقق المعروضة للإيجار", LinksTitle: "شقق للإيجار حسب المنطقة"}
	for _, a := range s.listed(ctx, "", nil, 12) {
		p.Listings = append(p.Listings, s.aptLink(a))
	}
	p.Links = s.areaLinks(ctx)
	p.LD = []any{
		map[string]any{"@context": "https://schema.org", "@type": "Organization", "name": "Shaqah", "alternateName": "شقة", "url": s.base() + "/", "logo": s.base() + "/brand/icon-512.png", "email": "info@shaqah.app"},
		map[string]any{"@context": "https://schema.org", "@type": "WebSite", "name": "شقة", "alternateName": "Shaqah", "url": s.base() + "/", "inLanguage": "ar-EG"},
	}
	return p
}

func (s *Server) seoAreasIndex(ctx context.Context, path string) *seoPage {
	var total int
	_ = s.db.QueryRow(ctx, `SELECT count(*) FROM apartments WHERE status='listed'`).Scan(&total)
	p := &seoPage{Path: path, Title: fmt.Sprintf("شقق للإيجار في القاهرة والجيزة – %d شقة متاحة | %s", total, siteNameAr),
		Desc:  fmt.Sprintf("%d شقة للإيجار في القاهرة والجيزة: مفروشة ونص فرش وعلى البلاط. اختار المنطقة وشوف الإيجار وتكلفة الاستلام كاملة، واطلب معاينة.", total),
		H1:    "شقق للإيجار في القاهرة والجيزة",
		Intro: "اختار المنطقة اللي عايز تسكن فيها، وشوف كل الشقق المتاحة للإيجار فيها بالأسعار وتكلفة الاستلام.", LinksTitle: "المناطق", ListTitle: "أحدث الشقق"}
	p.Crumbs = []seoLink{{Href: path, Text: "شقق للإيجار"}}
	p.Links = s.areaLinks(ctx)
	for _, a := range s.listed(ctx, "", nil, 12) {
		p.Listings = append(p.Listings, s.aptLink(a))
	}
	p.LD = []any{crumbsLD(s, p.Crumbs)}
	return p
}

func (s *Server) seoArea(ctx context.Context, a *seoArea, f *struct{ Slug, Value, Ar string }) *seoPage {
	where, args, kind, fslug := ` AND a.area_short=$1`, []any{a.Short}, "شقق", ""
	if f != nil {
		where += ` AND a.furnishing=$2`
		args = append(args, f.Value)
		kind, fslug = "شقق "+f.Ar, f.Slug
	}
	var n, lo, avg, hi int
	_ = s.db.QueryRow(ctx, `SELECT count(*), COALESCE(min(rent),0), COALESCE(round(avg(rent)),0)::int, COALESCE(max(rent),0) FROM apartments a WHERE a.status='listed'`+where, args...).Scan(&n, &lo, &avg, &hi)
	h1 := kind + " للإيجار في " + a.Ar
	p := &seoPage{Path: areaPath(a, fslug), H1: h1, ListTitle: "الشقق المتاحة", LinksTitle: "مناطق تانية"}
	if n > 0 {
		p.Title = fmt.Sprintf("%s – %d شقة متاحة | %s", h1, n, siteNameAr)
		p.Desc = fmt.Sprintf("%[2]s للإيجار في %[3]s: %[1]d شقة متاحة، الإيجار من %[4]s لـ %[5]s في الشهر. شقق متراجعة، تكلفة الاستلام واضحة، وعقد إيجار حسب القانون المصري. اطلب معاينة على شقة.", n, kind, a.Ar, egpAr(lo), egpAr(hi))
		p.Intro = fmt.Sprintf("عدد الشقق المتاحة دلوقتي: %[1]d (%[2]s للإيجار في %[3]s). الإيجار بيبدأ من %[4]s وبيوصل لـ %[5]s في الشهر، ومتوسطه %[6]s. كل شقة متراجعة من فريق شقة، وتقدر تشوف تكلفة الاستلام كاملة (الإيجار والتأمين والعمولة) قبل ما تطلب معاينة.", n, kind, a.Ar, egpAr(lo), egpAr(hi), egpAr(avg))
	} else {
		// Nothing to show yet: keep the page out of search results until it has apartments.
		p.NoIndex = true
		p.Title = h1 + " | " + siteNameAr
		p.Desc = fmt.Sprintf("%s على شقة: شقق متراجعة وتكلفة استلام واضحة وعقد إيجار حسب القانون المصري.", h1)
		p.Intro = fmt.Sprintf("مفيش شقق متاحة في %s دلوقتي. شوف المناطق القريبة، أو ارجع قريب.", a.Ar)
	}
	p.Crumbs = []seoLink{{Href: "/rent", Text: "شقق للإيجار"}, {Href: areaPath(a, ""), Text: "شقق للإيجار في " + a.Ar}}
	if f != nil {
		p.Crumbs = append(p.Crumbs, seoLink{Href: p.Path, Text: h1})
	}
	apts := s.listed(ctx, where, args, 24)
	items := []any{}
	for i, x := range apts {
		p.Listings = append(p.Listings, s.aptLink(x))
		items = append(items, map[string]any{"@type": "ListItem", "position": i + 1, "url": s.abs("/apartments/" + x.ID)})
	}
	// Furnishing variants of this area, then the other areas of the same group.
	for _, fs := range furnishingSlugs {
		if f == nil || fs.Slug != f.Slug {
			p.Links = append(p.Links, seoLink{Href: areaPath(a, fs.Slug), Text: "شقق " + fs.Ar + " للإيجار في " + a.Ar})
		}
	}
	for i := range seoAreas {
		if o := &seoAreas[i]; o.Group == a.Group && o.Slug != a.Slug {
			p.Links = append(p.Links, seoLink{Href: areaPath(o, fslug), Text: kind + " للإيجار في " + o.Ar})
		}
	}
	if len(apts) > 0 && len(apts[0].Photos) > 0 {
		p.Image = s.abs(apts[0].Photos[0])
	}
	p.LD = []any{crumbsLD(s, p.Crumbs), map[string]any{"@context": "https://schema.org", "@type": "ItemList", "name": h1, "numberOfItems": n, "itemListElement": items}}
	return p
}

func (s *Server) seoApartment(ctx context.Context, id string) *seoPage {
	a, err := scanApt(s.db.QueryRow(ctx, `SELECT `+aptCols+` FROM apartments a WHERE a.id::text=$1`, id))
	if err != nil || a.Status == "draft" {
		return &seoPage{Path: "/apartments/" + id, Title: "الشقة مش موجودة | " + siteNameAr, Desc: homeDesc, NoIndex: true}
	}
	a = a.publicView()
	name, area := aptNameAr(a), areaAr(a)
	h1 := name + " للإيجار في " + area
	p := &seoPage{Path: "/apartments/" + a.ID, H1: h1, NoIndex: a.Status != "listed"}
	price := ""
	if a.Rent != nil {
		price = " – " + egpAr(*a.Rent) + " شهرياً"
	}
	p.Title = h1 + price + " | " + siteNameAr
	var facts []string
	if f := furnishingAr[a.Furnishing]; f != "" {
		facts = append(facts, f)
	}
	if a.Beds > 0 {
		facts = append(facts, fmt.Sprintf("غرف النوم: %d", a.Beds))
	}
	if a.Baths > 0 {
		facts = append(facts, fmt.Sprintf("الحمامات: %d", a.Baths))
	}
	if a.Sqm != nil {
		facts = append(facts, fmt.Sprintf("%d م²", *a.Sqm))
	}
	if a.Floor != nil {
		facts = append(facts, fmt.Sprintf("الدور %d", *a.Floor))
	}
	if a.Rent != nil {
		facts = append(facts, "الإيجار "+egpAr(*a.Rent)+" في الشهر")
	}
	if a.DepositMonths > 0 {
		facts = append(facts, fmt.Sprintf("تأمين %d شهر", a.DepositMonths))
	}
	p.Facts = facts
	p.Desc = cut(strings.Join(facts, " · ")+". "+a.Description, 155)
	if a.Status == "rented" {
		p.Intro = "الشقة دي اتأجرت. شوف شقق تانية للإيجار في " + area + "."
	} else {
		p.Intro = cut(a.Description, 600)
	}
	if len(a.Photos) > 0 {
		p.Image, p.Photo = s.abs(a.Photos[0]), s.abs(a.Photos[0])
	}
	var x *seoArea
	if x = areaByShort(a.AreaShort); x != nil {
		p.Crumbs = []seoLink{{Href: "/rent", Text: "شقق للإيجار"}, {Href: areaPath(x, ""), Text: "شقق للإيجار في " + x.Ar}, {Href: p.Path, Text: name}}
		for _, o := range s.listed(ctx, ` AND a.area_short=$1 AND a.id::text<>$2`, []any{a.AreaShort, a.ID}, 6) {
			p.Listings = append(p.Listings, s.aptLink(o))
		}
		p.ListTitle = "شقق تانية للإيجار في " + x.Ar
		p.Links, p.LinksTitle = []seoLink{{Href: areaPath(x, ""), Text: "كل الشقق للإيجار في " + x.Ar}}, "شوف كمان"
	}
	photos := []string{}
	for _, ph := range a.Photos {
		photos = append(photos, s.abs(ph))
	}
	place := map[string]any{"@type": "Apartment", "name": h1, "numberOfBedrooms": a.Beds, "numberOfBathroomsTotal": a.Baths,
		"numberOfRooms": a.Beds + a.Receptions, "petsAllowed": a.Pets,
		"address": map[string]any{"@type": "PostalAddress", "addressLocality": area, "addressRegion": map[bool]string{true: "الجيزة", false: "القاهرة"}[x != nil && (x.Group == "Giza" || x.Group == "6th of October & Sheikh Zayed")], "addressCountry": "EG"}}
	if a.Sqm != nil {
		place["floorSize"] = map[string]any{"@type": "QuantitativeValue", "value": *a.Sqm, "unitCode": "MTK"}
	}
	if a.Lat != nil && a.Lng != nil {
		place["geo"] = map[string]any{"@type": "GeoCoordinates", "latitude": *a.Lat, "longitude": *a.Lng}
	}
	if len(photos) > 0 {
		place["image"] = photos
	}
	listing := map[string]any{"@context": "https://schema.org", "@type": "RealEstateListing", "name": h1, "description": p.Desc, "url": s.abs(p.Path),
		"datePosted": a.CreatedAt, "inLanguage": "ar-EG", "about": place}
	if len(photos) > 0 {
		listing["image"] = photos
	}
	if a.Rent != nil {
		offer := map[string]any{"@type": "Offer", "price": *a.Rent, "priceCurrency": "EGP", "businessFunction": "http://purl.org/goodrelations/v1#LeaseOut",
			"priceSpecification": map[string]any{"@type": "UnitPriceSpecification", "price": *a.Rent, "priceCurrency": "EGP", "unitCode": "MON"}}
		if a.Status == "listed" {
			offer["availability"] = "https://schema.org/InStock"
		} else {
			offer["availability"] = "https://schema.org/SoldOut"
		}
		listing["offers"] = offer
	}
	p.LD = []any{listing}
	if len(p.Crumbs) > 0 {
		p.LD = append(p.LD, crumbsLD(s, p.Crumbs))
	}
	return p
}

// ---------- output ----------

const seoStyle = `<style>.seo{max-width:1100px;margin:0 auto;padding:24px 16px;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#1d1d1f;line-height:1.7}` +
	`.seo a{color:#0f6f86;text-decoration:none}.seo h1{font-size:26px;margin:8px 0}.seo h2{font-size:18px;margin:24px 0 8px}` +
	`.seo ul{list-style:none;padding:0;margin:0;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}` +
	`.seo li{background:#fff;border-radius:12px;padding:10px 14px}.seo small{display:block;color:#6b7280}.seo nav{font-size:13px;color:#6b7280}` +
	`.seo img{max-width:100%;height:auto;border-radius:12px}</style>`

func (s *Server) seoHead(w http.ResponseWriter, r *http.Request) {
	p := s.seoFor(r)
	e := html.EscapeString
	var b strings.Builder
	img := p.Image
	if img == "" {
		img = s.base() + "/brand/og.png"
	}
	fmt.Fprintf(&b, "<title>%s</title>\n", e(p.Title))
	fmt.Fprintf(&b, `<meta name="description" content="%s" />`+"\n", e(p.Desc))
	if p.NoIndex {
		b.WriteString(`<meta name="robots" content="noindex, follow" />` + "\n")
	} else {
		fmt.Fprintf(&b, `<link rel="canonical" href="%s" />`+"\n", e(s.abs(p.Path)))
	}
	fmt.Fprintf(&b, `<meta property="og:site_name" content="شقة Shaqah" /><meta property="og:locale" content="ar_EG" /><meta property="og:type" content="website" />`+"\n")
	fmt.Fprintf(&b, `<meta property="og:title" content="%s" /><meta property="og:description" content="%s" /><meta property="og:url" content="%s" />`+"\n", e(p.Title), e(p.Desc), e(s.abs(p.Path)))
	fmt.Fprintf(&b, `<meta property="og:image" content="%s" /><meta name="twitter:card" content="summary_large_image" /><meta name="twitter:image" content="%s" />`+"\n", e(img), e(img))
	for _, ld := range p.LD {
		j, _ := json.Marshal(ld)
		// "</" can't appear inside a script element.
		fmt.Fprintf(&b, `<script type="application/ld+json">%s</script>`+"\n", strings.ReplaceAll(string(j), "</", `<\/`))
	}
	b.WriteString(seoStyle)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(b.String()))
}

func (s *Server) seoBody(w http.ResponseWriter, r *http.Request) {
	p := s.seoFor(r)
	e := html.EscapeString
	var b strings.Builder
	b.WriteString(`<div class="seo">`)
	if len(p.Crumbs) > 0 {
		b.WriteString(`<nav aria-label="breadcrumb"><a href="/">الرئيسية</a>`)
		for _, c := range p.Crumbs {
			fmt.Fprintf(&b, ` › <a href="%s">%s</a>`, e(c.Href), e(c.Text))
		}
		b.WriteString(`</nav>`)
	}
	fmt.Fprintf(&b, `<h1>%s</h1>`, e(p.H1))
	if len(p.Facts) > 0 {
		fmt.Fprintf(&b, `<p><strong>%s</strong></p>`, e(strings.Join(p.Facts, " · ")))
	}
	if p.Photo != "" {
		fmt.Fprintf(&b, `<img src="%s" alt="%s" width="800" height="600" />`, e(p.Photo), e(p.H1))
	}
	if p.Intro != "" {
		fmt.Fprintf(&b, `<p>%s</p>`, e(p.Intro))
	}
	list := func(title string, ls []seoLink) {
		if len(ls) == 0 {
			return
		}
		fmt.Fprintf(&b, `<h2>%s</h2><ul>`, e(title))
		for _, l := range ls {
			fmt.Fprintf(&b, `<li><a href="%s">%s</a>`, e(l.Href), e(l.Text))
			if l.Sub != "" {
				fmt.Fprintf(&b, `<small>%s</small>`, e(l.Sub))
			}
			b.WriteString(`</li>`)
		}
		b.WriteString(`</ul>`)
	}
	list(p.ListTitle, p.Listings)
	list(p.LinksTitle, p.Links)
	b.WriteString(`</div>`)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(b.String()))
}

func (s *Server) robotsTxt(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	fmt.Fprintf(w, "User-agent: *\nAllow: /\nDisallow: /owner/\nDisallow: /tenant/\nDisallow: /broker/\nDisallow: /admin/\nDisallow: /api/\nDisallow: /login\nDisallow: /register\n\nSitemap: %s/sitemap.xml\n", s.base())
}

func (s *Server) sitemapXML(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	type u struct{ loc, mod, freq, pri string }
	today := time.Now().Format("2006-01-02")
	urls := []u{{"/", today, "daily", "1.0"}, {"/rent", today, "daily", "0.9"}, {"/owners", "", "monthly", "0.7"}, {"/terms", "", "yearly", "0.2"}, {"/privacy", "", "yearly", "0.2"}}
	// Area pages (and their furnishing variants) that have apartments to show.
	if rows, err := s.db.Query(ctx, `SELECT area_short, furnishing, count(*), to_char(max(updated_at),'YYYY-MM-DD') FROM apartments WHERE status='listed' GROUP BY 1, 2`); err == nil {
		seen := map[string]string{}
		for rows.Next() {
			var short, furn, mod string
			var n int
			if rows.Scan(&short, &furn, &n, &mod) != nil {
				continue
			}
			a := areaByShort(short)
			if a == nil {
				continue
			}
			if seen[a.Slug] < mod {
				seen[a.Slug] = mod
			}
			for _, f := range furnishingSlugs {
				if f.Value == furn {
					urls = append(urls, u{areaPath(a, f.Slug), mod, "daily", "0.7"})
				}
			}
		}
		rows.Close()
		for slug, mod := range seen {
			urls = append(urls, u{"/rent/" + slug, mod, "daily", "0.8"})
		}
	}
	if rows, err := s.db.Query(ctx, `SELECT id::text, to_char(updated_at,'YYYY-MM-DD') FROM apartments WHERE status='listed' ORDER BY published_at DESC NULLS LAST LIMIT 45000`); err == nil {
		for rows.Next() {
			var id, mod string
			if rows.Scan(&id, &mod) == nil {
				urls = append(urls, u{"/apartments/" + id, mod, "weekly", "0.6"})
			}
		}
		rows.Close()
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n" + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` + "\n")
	for _, x := range urls {
		fmt.Fprintf(&b, "<url><loc>%s</loc>", html.EscapeString(s.abs(x.loc)))
		if x.mod != "" {
			fmt.Fprintf(&b, "<lastmod>%s</lastmod>", x.mod)
		}
		fmt.Fprintf(&b, "<changefreq>%s</changefreq><priority>%s</priority></url>\n", x.freq, x.pri)
	}
	b.WriteString("</urlset>\n")
	_, _ = w.Write([]byte(b.String()))
}
