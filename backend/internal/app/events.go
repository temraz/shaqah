package app

import (
	"context"
	"log/slog"
	"strings"
	"time"
)

// The notification center. Every action fires an event; each recipient gets an in-app notification,
// and an email when the admin's email rule for (event, recipient role) is on.

const (
	EvWelcome         = "welcome"
	EvVisitRequested  = "visit_requested"
	EvVisitConfirmed  = "visit_confirmed"
	EvVisitCancelled  = "visit_cancelled"
	EvPublished       = "apartment_published"
	EvBrokerAssigned  = "broker_assigned"
	EvDealStage       = "deal_stage"
	EvDealLost        = "deal_lost"
	EvCommissionPaid  = "commission_paid"
	EvContractSent    = "contract_sent"
	EvContractSigned  = "contract_approved"
	EvContractEnded   = "contract_ended"
	EvPaymentClaimed  = "payment_claimed"
	EvPaymentApproved = "payment_approved"
	EvPaymentRejected = "payment_rejected"
	EvPaymentRecorded = "payment_recorded"
	EvRentDue         = "rent_due"
	EvRentLate        = "rent_late"
	EvLeaseEnding     = "lease_ending"
)

type msg struct{ TitleEn, BodyEn, TitleAr, BodyAr string }

// EventDef describes an event for the admin's notification center, with one message per recipient role.
type EventDef struct {
	Key     string         `json:"key"`
	Label   string         `json:"label"`
	LabelAr string         `json:"label_ar"`
	Group   string         `json:"group"`
	Msgs    map[string]msg `json:"-"`
	Roles   []string       `json:"roles"`
}

var catalog = []EventDef{
	{Key: EvWelcome, Group: "Account", Label: "New account", LabelAr: "حساب جديد", Msgs: map[string]msg{
		"owner":  {"Welcome to Shaqah, {name}!", "List your apartment and we'll take care of the rest.", "أهلاً بيك في منصة شقة يا {name}!", "اعرض شقتك وإحنا هنتولى الباقي."},
		"tenant": {"Welcome to Shaqah, {name}!", "Find your next apartment and book a visit in a minute.", "أهلاً بيك في منصة شقة يا {name}!", "لاقي شقتك الجاية واحجز معاينة في دقيقة."},
		"broker": {"Welcome to Shaqah, {name}!", "Shaqah reviews your account before assigning apartments.", "أهلاً بيك في منصة شقة يا {name}!", "شقة بتراجع حسابك قبل ما تعيّن عليك شقق."},
	}},
	{Key: EvVisitRequested, Group: "Visits", Label: "Visit requested", LabelAr: "طلب معاينة", Msgs: map[string]msg{
		"broker": {"{tenant} wants to visit", "{apartment} · {when}", "{tenant} عايز يعاين", "{apartment} · {when}"},
		"owner":  {"A tenant asked to visit your apartment", "{apartment} · {when}", "مستأجر طلب يعاين شقتك", "{apartment} · {when}"},
		"admin":  {"Visit request on an apartment with no property manager", "{apartment} · {when} · assign a property manager", "طلب معاينة على شقة لسه من غير مدير عقاري", "{apartment} · {when} · عيّن مدير عقاري"},
	}},
	{Key: EvVisitConfirmed, Group: "Visits", Label: "Visit confirmed", LabelAr: "تأكيد معاينة", Msgs: map[string]msg{
		"tenant": {"Your visit is confirmed", "{apartment} · {when}", "معاينتك اتأكدت", "{apartment} · {when}"},
		"owner":  {"A visit to your apartment is confirmed", "{apartment} · {when}", "معاينة لشقتك اتأكدت", "{apartment} · {when}"},
	}},
	{Key: EvVisitCancelled, Group: "Visits", Label: "Visit cancelled", LabelAr: "إلغاء معاينة", Msgs: map[string]msg{
		"broker": {"{tenant} cancelled the visit", "{apartment}", "{tenant} لغى المعاينة", "{apartment}"},
	}},
	{Key: EvPublished, Group: "Apartments", Label: "Apartment published", LabelAr: "نشر شقة", Msgs: map[string]msg{
		"owner": {"Your apartment is live", "Tenants can see it now. We're assigning a property manager, usually within 24 hours.", "شقتك اتعرضت", "المستأجرين يقدروا يشوفوها دلوقتي. وبنعيّن مدير عقاري، غالباً خلال 24 ساعة."},
		"admin": {"New apartment needs a property manager", "{apartment} · {owner}", "شقة جديدة محتاجة مدير عقاري", "{apartment} · {owner}"},
	}},
	{Key: EvBrokerAssigned, Group: "Apartments", Label: "Property manager assigned", LabelAr: "تعيين مدير عقاري", Msgs: map[string]msg{
		"owner":  {"Your apartment is now listed", "{broker} from Shaqah is handling {apartment}.", "شقتك اتعرضت", "{broker} من منصة شقة مسؤول عن {apartment}."},
		"broker": {"New apartment assigned to you", "{apartment}", "شقة جديدة اتعيّنت لك", "{apartment}"},
	}},
	{Key: EvDealStage, Group: "Deals", Label: "Progress with an interested tenant", LabelAr: "تحديث على مستأجر مهتم", Msgs: map[string]msg{
		"owner": {"{head_en}", "{apartment}", "{head_ar}", "{apartment}"},
	}},
	{Key: EvCommissionPaid, Group: "Deals", Label: "Tenant agreed, commission proof uploaded", LabelAr: "اتفاق مع مستأجر وإثبات العمولة اترفع", Msgs: map[string]msg{
		"admin": {"Commission proof uploaded", "{broker} agreed a lease on {apartment} · {amount}", "اترفع إثبات دفع العمولة", "{broker} اتفق مع مستأجر على {apartment} · {amount}"},
	}},
	{Key: EvDealLost, Group: "Deals", Label: "Interested tenant dropped out", LabelAr: "مستأجر مهتم ماكملش", Msgs: map[string]msg{
		"owner": {"A tenant interested in your apartment dropped out", "{apartment} · {reason}", "مستأجر كان مهتم بشقتك ماكملش", "{apartment} · {reason}"},
	}},
	{Key: EvContractSent, Group: "Contracts", Label: "Contract ready for approval", LabelAr: "عقد جاهز للموافقة", Msgs: map[string]msg{
		"owner": {"Contract with {tenant} is ready for your approval", "{apartment} · Add your details and invoices, then approve.", "عقد {tenant} جاهز لموافقتك", "{apartment} · ضيف بياناتك والفواتير وبعدين وافق."},
	}},
	{Key: EvContractSigned, Group: "Contracts", Label: "Contract signed", LabelAr: "توقيع العقد", Msgs: map[string]msg{
		"tenant": {"Your contract is signed. Welcome home!", "{apartment} · Your payments timeline starts {start}.", "عقدك اتمضى. نورت بيتك!", "{apartment} · جدول دفعاتك بيبدأ {start}."},
		"broker": {"The owner approved the contract with {tenant}", "{apartment}", "المالك وافق على عقد {tenant}", "{apartment}"},
	}},
	{Key: EvContractEnded, Group: "Contracts", Label: "Contract ended", LabelAr: "إنهاء العقد", Msgs: map[string]msg{
		"tenant": {"Your lease has ended", "{apartment}", "عقدك انتهى", "{apartment}"},
		"broker": {"A lease ended; the apartment is back for rent", "{apartment}", "عقد انتهى والشقة رجعت للإيجار", "{apartment}"},
	}},
	{Key: EvPaymentClaimed, Group: "Rent", Label: "Tenant sent payment proof", LabelAr: "إثبات دفع من المستأجر", Msgs: map[string]msg{
		"owner": {"{tenant} sent proof of payment for {month}", "{amount} · Check it and approve.", "{tenant} بعت إثبات دفع {month}", "{amount} · راجعه ووافق."},
	}},
	{Key: EvPaymentApproved, Group: "Rent", Label: "Payment approved", LabelAr: "تأكيد الدفعة", Msgs: map[string]msg{
		"tenant": {"The owner confirmed your payment for {month}", "{amount}", "المالك أكد دفعة {month}", "{amount}"},
	}},
	{Key: EvPaymentRejected, Group: "Rent", Label: "Payment not received", LabelAr: "دفعة ماوصلتش", Msgs: map[string]msg{
		"tenant": {"The owner did not confirm your payment for {month}", "{note}", "المالك ما أكدش دفعة {month}", "{note}"},
	}},
	{Key: EvPaymentRecorded, Group: "Rent", Label: "Payment recorded by owner", LabelAr: "تسجيل دفعة من المالك", Msgs: map[string]msg{
		"tenant": {"Your payment for {month} was recorded", "{amount}", "دفعة {month} اتسجلت", "{amount}"},
	}},
	{Key: EvRentDue, Group: "Reminders", Label: "Rent due in 3 days", LabelAr: "تذكير قبل ميعاد الإيجار", Msgs: map[string]msg{
		"tenant": {"Rent of {amount} is due on {date}", "{apartment}", "إيجار {amount} مستحق يوم {date}", "{apartment}"},
	}},
	{Key: EvRentLate, Group: "Reminders", Label: "Rent late", LabelAr: "إيجار متأخر", Msgs: map[string]msg{
		"tenant": {"Your rent for {month} is late", "{amount} · After you pay, send the proof on Shaqah.", "إيجار {month} متأخر", "{amount} · بعد ما تدفع، ابعت الإثبات على منصة شقة."},
		"owner":  {"{tenant}'s rent for {month} is late", "{amount} · {apartment}", "إيجار {tenant} عن {month} متأخر", "{amount} · {apartment}"},
	}},
	{Key: EvLeaseEnding, Group: "Reminders", Label: "Lease ending in 60 days", LabelAr: "العقد بيخلص بعد 60 يوم", Msgs: map[string]msg{
		"owner":  {"Lease ends on {date}", "{apartment} · Renew or relist.", "العقد بيخلص {date}", "{apartment} · جدد أو اعرضها تاني."},
		"tenant": {"Your lease ends on {date}", "{apartment} · Talk to Shaqah to renew.", "عقدك بيخلص {date}", "{apartment} · كلّم شقة عشان تجدد."},
	}},
}

func init() {
	for i := range catalog {
		for role := range catalog[i].Msgs {
			catalog[i].Roles = append(catalog[i].Roles, role)
		}
	}
}

func eventDef(key string) *EventDef {
	for i := range catalog {
		if catalog[i].Key == key {
			return &catalog[i]
		}
	}
	return nil
}

// ensureEmailRules adds a rule (on by default) for every event and recipient role that has none yet.
func (s *Server) ensureEmailRules(ctx context.Context) error {
	for _, e := range catalog {
		for role := range e.Msgs {
			if _, err := s.db.Exec(ctx, `INSERT INTO email_rules(event, role) VALUES ($1,$2) ON CONFLICT DO NOTHING`, e.Key, role); err != nil {
				return err
			}
		}
	}
	return nil
}

// Event is one action. To maps a recipient role to a user id ("*" for role admin = every admin).
type Event struct {
	Key      string
	To       map[string]string
	Args     map[string]string
	Link     string // fallback when there is no apartment
	Apt      string // the apartment the event is about: each role is sent to its own page for it
	Contract string // for tenants: their rental page instead of the apartment page
}

// linkFor sends each recipient to the apartment's details in their own account.
func (e Event) linkFor(role string) string {
	if e.Apt == "" {
		return e.Link
	}
	switch role {
	case "owner":
		return "/owner/apartments/" + e.Apt
	case "broker":
		return "/broker/apartments/" + e.Apt
	case "tenant":
		if e.Contract != "" {
			return "/tenant/rentals/" + e.Contract
		}
		return "/tenant/apartments/" + e.Apt
	case "admin":
		return "/admin"
	}
	return e.Link
}

func fill(t string, args map[string]string) string {
	for k, v := range args {
		t = strings.ReplaceAll(t, "{"+k+"}", v)
	}
	return t
}

var arMonths = strings.NewReplacer("January", "يناير", "February", "فبراير", "March", "مارس", "April", "أبريل", "May", "مايو", "June", "يونيو",
	"July", "يوليو", "August", "أغسطس", "September", "سبتمبر", "October", "أكتوبر", "November", "نوفمبر", "December", "ديسمبر",
	"Morning", "الصبح", "Afternoon", "بعد الضهر", "Evening", "بالليل", "Visit scheduled", "معاينة متحددة", "Visited", "اتعاينت", "Negotiating", "تفاوض", "Won", "اتقفلت")

// fillAr fills an Arabic message and writes months, times, stages and amounts the Arabic way.
func fillAr(t string, args map[string]string) string {
	ar := map[string]string{}
	for k, v := range args {
		if strings.HasPrefix(v, "EGP ") {
			v = strings.TrimPrefix(v, "EGP ") + " ج.م"
		}
		ar[k] = arMonths.Replace(v)
	}
	return fill(t, ar)
}

// emit stores the in-app notifications and sends the emails the rules allow. Failures are logged, not returned.
func (s *Server) emit(ctx context.Context, e Event) {
	def := eventDef(e.Key)
	if def == nil {
		slog.Error("unknown event", "key", e.Key)
		return
	}
	for role, uid := range e.To {
		m, okRole := def.Msgs[role]
		if !okRole || uid == "" {
			continue
		}
		ids := []string{uid}
		if uid == "*" {
			ids = nil
			rows, err := s.db.Query(ctx, `SELECT id::text FROM users WHERE role=$1 AND blocked_at IS NULL`, role) // users_role_idx
			if err != nil {
				slog.Error("emit recipients", "err", err)
				continue
			}
			for rows.Next() {
				var id string
				if rows.Scan(&id) == nil {
					ids = append(ids, id)
				}
			}
			rows.Close()
		}
		link := e.linkFor(role)
		titleEn, bodyEn, titleAr, bodyAr := fill(m.TitleEn, e.Args), fill(m.BodyEn, e.Args), fillAr(m.TitleAr, e.Args), fillAr(m.BodyAr, e.Args)
		var enabled bool
		_ = s.db.QueryRow(ctx, `SELECT enabled FROM email_rules WHERE event=$1 AND role=$2`, e.Key, role).Scan(&enabled) // email_rules_pkey
		for _, id := range ids {
			if _, err := s.db.Exec(ctx, `INSERT INTO notifications(user_id, event, title, body, title_ar, body_ar, link) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
				id, e.Key, titleEn, bodyEn, titleAr, bodyAr, link); err != nil {
				slog.Error("notify", "err", err)
			}
			if !enabled {
				continue
			}
			var email string
			if err := s.db.QueryRow(ctx, `SELECT email FROM users WHERE id=$1`, id).Scan(&email); err != nil {
				continue
			}
			url := ""
			if link != "" {
				url = strings.TrimRight(s.cfg.PublicURL, "/") + link
			}
			go s.sendLogged(e.Key, email, titleAr, bodyAr, titleEn, bodyEn, url)
		}
	}
}

// sendLogged sends one notification email in the background and records it in the email log.
func (s *Server) sendLogged(event, to, titleAr, bodyAr, titleEn, bodyEn, link string) {
	subject, text, html := noticeEmail(titleAr, bodyAr, titleEn, bodyEn, link)
	status, errText := "sent", ""
	if err := s.mail.Send(to, subject, text, html); err != nil {
		status, errText = "failed", err.Error()
		slog.Warn("notification email failed", "event", event, "err", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_, _ = s.db.Exec(ctx, `INSERT INTO email_log(event, to_email, subject, status, error) VALUES ($1,$2,$3,$4,$5)`, event, to, subject, status, errText)
}

// stageHeadline: the owner's notification for a deal moving forward, worded per stage.
func stageHeadline(stage string) (en, ar string) {
	switch stage {
	case "Visit scheduled":
		return "A visit to your apartment is booked", "اتحدد ميعاد معاينة لشقتك"
	case "Visited":
		return "A tenant visited your apartment", "مستأجر عاين شقتك"
	case "Negotiating":
		return "Your property manager is negotiating with a tenant", "المدير العقاري بيتفاوض مع مستأجر على شقتك"
	case "Won":
		return "Good news: a tenant agreed to rent your apartment", "خبر حلو: مستأجر وافق يأجر شقتك"
	}
	return "Update on your apartment", "تحديث على شقتك"
}
