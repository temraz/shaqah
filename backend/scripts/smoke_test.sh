#!/usr/bin/env bash
# End-to-end check of the Shaqah API against the demo data (stack must be up: docker compose up -d).
# Walks every screen's flow: sign-in, browse, visit, take over, deal, contract, approve, rent proof, admin.
set -euo pipefail
API=${API:-http://localhost:8180/api/v1}
pass=0
check() { pass=$((pass+1)); printf '  ✓ %s\n' "$1"; }
fail() { printf '  ✗ %s\n' "$1"; exit 1; }
req() { # method path [token] [json]
  local m=$1 p=$2 t=${3:-} d=${4:-}
  curl -sS -X "$m" "$API$p" -H 'Content-Type: application/json' ${t:+-H "Authorization: Bearer $t"} ${d:+-d "$d"}
}
login() { # email → token (dev mode returns the code)
  local code
  code=$(req POST /auth/request-code "" "{\"email\":\"$1\"}" | jq -r .dev_code)
  [[ ${#code} == 4 ]] || fail "4-digit code for $1"
  req POST /auth/verify "" "{\"email\":\"$1\",\"code\":\"$code\"}" | jq -r .token
}

echo "Auth"
OWNER=$(login ahmed@example.com); [[ $OWNER != null ]] && check "owner signs in with a 4-digit code"
MONA=$(login mona@example.com); TENANT=$(login sara@example.com); BROKER=$(login karim@example.com); ADMIN=$(login admin@example.com)
[[ $(req GET /me "$BROKER" | jq -r .role) == broker ]] && check "GET /me"
NEW=$(req POST /auth/request-code "" '{"email":"new.person@example.com"}' | jq -r .dev_code)
REG=$(req POST /auth/verify "" "{\"email\":\"new.person@example.com\",\"code\":\"$NEW\"}")
[[ $(echo "$REG" | jq -r .needs_registration) == true ]] && check "new email needs registration"
NT=$(req POST /auth/register "" "{\"registration_token\":\"$(echo "$REG" | jq -r .registration_token)\",\"name\":\"Nora Samy\",\"phone\":\"01012345670\",\"role\":\"tenant\",\"accept_terms\":true}" | jq -r .token)
[[ $NT != null ]] && check "register a tenant (name, +20 mobile, terms)"
[[ $(req POST /auth/verify "" '{"email":"sara@example.com","code":"0000"}' | jq -r .error) =~ (wrong_code|code_expired) ]] && check "wrong code is refused"

echo "Public"
[[ $(req GET /config | jq -r .tenant_commission_pct) == 2.5 ]] && check "commission in /config"
TOTAL=$(req GET "/apartments" | jq .total); [[ $TOTAL -ge 4 ]] && check "browse: $TOTAL listed apartments"
[[ $(req GET "/apartments?area=Madinaty" | jq .total) == 1 ]] && check "filter by area"
[[ $(req GET "/apartments?beds=3&furnishing=Semi-furnished&sort=rent_asc" | jq .total) == 2 ]] && check "filter by bedrooms + furnishing"
[[ $(req GET "/apartments?amenities=Pool" | jq .total) -ge 1 && $(req GET "/apartments?amenities=Pool" | jq "[.items[] | select(.amenities | index(\"Pool\") | not)] | length") == 0 ]] && check "filter by amenity"
A1=$(req GET "/apartments?area=New%20Cairo" | jq -r '.items[0].id')
PAGE=$(req GET "/apartments/$A1")
[[ $(echo "$PAGE" | jq -r .apartment.address) == "" && $(echo "$PAGE" | jq .move_in.commission) == 8400 ]] && check "apartment page hides the address, move-in cost uses the 2.5% fee"

echo "Tenant"
A6=$(req GET "/apartments?area=Heliopolis" | jq -r '.items[0].id')
V=$(req POST "/apartments/$A6/visits" "$NT" "{\"date\":\"$(date -v+2d +%F 2>/dev/null || date -d '+2 day' +%F)\",\"slot\":\"Evening\",\"note\":\"Hi\"}")
VID=$(echo "$V" | jq -r .id); [[ $VID != null ]] && check "request a visit"
[[ $(req POST "/apartments/$A6/visits" "$NT" "{\"date\":\"$(date -v+3d +%F 2>/dev/null || date -d '+3 day' +%F)\",\"slot\":\"Morning\"}" | jq -r .error) == conflict ]] && check "one open request per apartment"
req PUT "/me/saved/$A6" "$NT" >/dev/null; [[ $(req GET /me/saved "$NT" | jq length) == 1 ]] && check "save an apartment"
[[ $(req GET /me/visits "$NT" | jq length) == 1 ]] && check "my visits"

echo "Broker"
[[ $(req GET /broker/apartments "$BROKER" | jq length) -ge 2 ]] && check "broker's apartments"
[[ $(req GET /broker/attention "$BROKER" | jq '[.[] | select(.kind=="request")] | length') -ge 2 ]] && check "attention lists new requests"
BOARD=$(req GET "/broker/apartments/$A6" "$BROKER")
[[ $(echo "$BOARD" | jq '.board.requests | length') -ge 2 ]] && check "board shows the new requests"
OPP=$(req POST "/visits/$VID/take-over" "$BROKER" '{}' | jq -r .id); [[ $OPP != null ]] && check "take over a visit → opportunity"
[[ $(req PATCH "/opportunities/$OPP" "$BROKER" '{"stage":"Negotiating","offered_rent":24000}' | jq -r .stage) == Negotiating ]] && check "drag to Negotiating, save offer"
[[ $(req POST "/opportunities/$OPP/notes" "$BROKER" '{"text":"Called her"}' | jq '.notes | length') -ge 3 ]] && check "add a note"
C=$(req POST "/opportunities/$OPP/contract" "$BROKER")
CID=$(echo "$C" | jq -r .id); [[ $(echo "$C" | jq -r '"\(.rent)|\(.start)|\(.months)|\(.deposit)|\(.pay_day)|\(.tenant_phone)|\(.unit_desc)|\(.inventory|length)"') == "0||0|null|null|||0" ]] && check "contract draft starts blank (no default values)"
[[ $(echo "$C" | jq -r '.tenant_name + .landlord_name') == "" && $(echo "$C" | jq -r .tenant_label) != "" ]] && check "draft names start blank (full name as on the ID), screens use the account name"
[[ $(req GET "/contracts/$CID" "$BROKER" | jq '.missing | index("start date") != null and index("deposit") != null') == true ]] && check "every term is required"
req PUT "/contracts/$CID" "$BROKER" '{"start":"2027-01-01","months":12,"rent":24000,"deposit":48000,"pay_day":1,"increase_pct":10,"notice_days":60,"late_months":2,"tenant_phone":"01012345678","unit_desc":"Apt 3, Mivida, New Cairo","court":"محكمة القاهرة الجديدة الجزئية","pay_every":"Every 3 months","tenant_name":"Sara Mohamed Hassan Aly","tenant_id_no":"29501011234567","tenant_address":"Nasr City","inventory":[{"name":"Fridge","qty":1,"value":20000,"invoice":"fake.pdf"}]}' >/dev/null
[[ $(req GET "/contracts/$CID" "$BROKER" | jq -r '.contract.inventory[0].invoice') == "" ]] && check "broker can't attach invoices"
req POST "/contracts/$CID/send" "$BROKER" >/dev/null && check "send to owner"
MISS=$(req POST "/contracts/$CID/approve" "$MONA" | jq -r .message); [[ $MISS == Still* ]] && check "approve refused while details are missing"
[[ $(req POST "/opportunities/$OPP/win" "$BROKER" '{"tenant":{"files":[{"name":"t.jpg","url":"/uploads/t.jpg"}]}}' | jq -r .message) == *contract* ]] && check "can't close the deal before the contract is filled in"
req PUT "/contracts/$CID" "$MONA" '{"landlord_name":"Mona Adel Ibrahim","landlord_id_no":"28505150101234","landlord_address":"Heliopolis","inventory":[{"name":"Fridge","qty":1,"value":20000,"invoice":"fridge.pdf","invoice_url":"/uploads/x.pdf"}]}' >/dev/null
[[ $(req POST "/opportunities/$OPP/win" "$BROKER" '{"tenant":{"files":[{"name":"t.jpg","url":"/uploads/t.jpg"}]}}' | jq -r .message) == *signed* ]] && check "can't close the deal before the signed contract is uploaded"
CHK=$(req PUT "/contracts/$CID/checkin" "$BROKER" '[{"id":"a1","area":"Living room","condition":"Good","notes":"Small scratch on the door","photos":["/uploads/room.jpg"]}]')
[[ $(echo "$CHK" | jq -r '.checkin[0].area') == "Living room" ]] && check "property manager fills the move-in report"
[[ $(req PUT "/contracts/$CID/signed" "$BROKER" '{"files":[{"name":"signed.pdf","url":"/uploads/signed.pdf"}]}' | jq '.signed_files | length') == 1 ]] && check "property manager uploads the signed contract"
[[ $(req PATCH "/opportunities/$OPP" "$BROKER" '{"stage":"Won"}' | jq -r .message) == *commission* ]] && check "can't close as Won without commission proof"
[[ $(req POST "/opportunities/$OPP/win" "$BROKER" '{"tenant":{"files":[]}}' | jq -r .message) == *tenant* ]] && check "win needs the tenant's proof"
[[ $(req GET "/opportunities/$OPP" "$BROKER" | jq .commission.tenant) == 7200 ]] && check "deal shows Shaqah's expected commission"
# Raising the owner rate only affects apartments created afterwards: this deal's apartment keeps 0% for the owner.
req PUT /admin/settings "$ADMIN" '{"owner_commission_pct":1,"tenant_commission_pct":2.5}' >/dev/null
[[ $(req GET "/opportunities/$OPP" "$BROKER" | jq .commission.owner) == 0 ]] && check "new rates don't change an apartment that's already listed"
NEWAPT=$(req POST /owner/apartments "$OWNER" '{}'); [[ $(echo "$NEWAPT" | jq .owner_commission_pct) == 1 && $(echo "$NEWAPT" | jq .tenant_commission_pct) == 2.5 ]] && check "a new apartment takes today's rates"
WIN=$(req POST "/opportunities/$OPP/win" "$BROKER" '{"tenant":{"method":"InstaPay","files":[{"name":"t.jpg","url":"/uploads/t.jpg"}]}}')
[[ $(echo "$WIN" | jq -r .stage) == Won && $(echo "$WIN" | jq .commission_proof.owner) == null && $(echo "$WIN" | jq .commission_proof.tenant.amount) == 7200 ]] && check "tenant proof → Won (owner pays nothing on this apartment)"
BACK=$(req PATCH "/opportunities/$OPP" "$BROKER" '{"stage":"Negotiating"}')
[[ $(echo "$BACK" | jq -r .stage) == Negotiating && $(echo "$BACK" | jq .commission_proof) == null ]] && check "moving a won deal back drops its commission proof"
[[ $(req PATCH "/opportunities/$OPP" "$BROKER" '{"stage":"Won"}' | jq -r .message) == *commission* ]] && check "closing again asks for the proof again"
req PUT /admin/settings "$ADMIN" '{"owner_commission_pct":0,"tenant_commission_pct":2.5}' >/dev/null

echo "Owner"
OWNERS_INV=$(req GET "/contracts/$CID" "$MONA" | jq -r '.contract.inventory[0].invoice'); [[ $OWNERS_INV == fridge.pdf ]] && check "owner attaches an invoice"
req PUT /admin/settings "$ADMIN" '{"owner_commission_pct":1,"tenant_commission_pct":2.5}' >/dev/null
ACT=$(req POST "/contracts/$CID/approve" "$MONA")
[[ $(echo "$ACT" | jq -r .status) == active && $(echo "$ACT" | jq .owner_commission) == 0 && $(echo "$ACT" | jq .tenant_commission) == 7200 ]] && check "approve → active, commissions at the apartment's own rates (0% owner, 2.5% tenant)"
PAYS=$(req GET "/contracts/$CID" "$MONA" | jq -c '[.payments[].amount]'); [[ $PAYS == "[72000,72000,72000,72000]" ]] && check "plan every 3 months → 4 payments of 3 months' rent"
DASH=$(req GET /owner/dashboard "$OWNER")
[[ $(echo "$DASH" | jq '[.attention[] | select(.kind=="claim")] | length') == 1 ]] && check "dashboard: proof waiting for approval"
[[ $(echo "$DASH" | jq '[.attention[] | select(.kind=="late")] | length') -ge 1 ]] && check "dashboard: late rent"
OAPTS=$(req GET "/owner/apartments" "$OWNER")
[[ $(echo "$OAPTS" | jq length) == 6 && $(echo "$DASH" | jq '.phase_counts.rented') -ge 1 ]] && check "owner apartments list with phases and filter counts"
[[ $(req GET "/owner/apartments?limit=2&offset=2" "$OWNER" | jq length) == 2 && $(req GET "/owner/apartments?phase=rented" "$OWNER" | jq '[.[] | select(.phase!="rented")] | length') == 0 ]] && check "owner list pages 20 at a time and filters by phase"
A2=$(req GET "/owner/apartments?phase=rented" "$OWNER" | jq -r '.[0].apartment.id')
APAGE=$(req GET "/owner/apartments/$A2" "$OWNER"); [[ $(echo "$APAGE" | jq '.lease.payments | length') == 12 ]] && check "apartment page: lease with 12 payments"
PID=$(echo "$DASH" | jq -r '[.attention[] | select(.kind=="claim")][0].payment_id')
[[ $(req POST "/payments/$PID/approve" "$OWNER" | jq -r "map(select(.id==\"$PID\"))[0].status") == paid ]] && check "approve the tenant's proof"
A1PAGE=$(req GET "/owner/apartments/$A1" "$OWNER"); [[ $(echo "$A1PAGE" | jq -r '.board.opportunities[0].tenant_name') == *"***"* ]] && check "owner board masks tenant names"

echo "Tenant rent"
R=$(req GET /me/rentals "$TENANT" | jq -r '.[0].contract.id')
LATE=$(req GET "/rentals/$R" "$TENANT" | jq -r '[.payments[] | select(.status=="late")][0].id')
UP=$(curl -sS -X POST "$API/uploads" -H "Authorization: Bearer $TENANT" -F "file=@$(dirname "$0")/../mail/logo.png;filename=receipt.png" | jq -r .url)
[[ $UP == /uploads/* ]] && check "upload proof file"
[[ $(req POST "/payments/$LATE/claim" "$TENANT" "{\"method\":\"InstaPay\",\"note\":\"done\",\"files\":[{\"name\":\"receipt.png\",\"url\":\"$UP\"}]}" | jq -r "map(select(.id==\"$LATE\"))[0].status") == pending ]] && check "tenant reports a payment → waiting for approval"
[[ $(req POST "/payments/$LATE/reject" "$OWNER" '{"note":"Not in my account yet"}' | jq -r "map(select(.id==\"$LATE\"))[0].rejected.text") == "Not in my account yet" ]] && check "owner: not received, with a note"
[[ $(req GET /me/notifications "$TENANT" | jq .unread) -ge 1 ]] && check "tenant gets a notification"

echo "Admin"
DB=$(req GET "/admin/dashboard?period=month" "$ADMIN"); [[ $(echo "$DB" | jq '.trend | length') == 12 && $(echo "$DB" | jq .current.leases_signed) -ge 1 && $(echo "$DB" | jq .current.visit_requests) -ge 1 && $(echo "$DB" | jq .previous.leases_signed) != null ]] && check "admin dashboard: 12-month trend, this period vs the one before"
[[ $(req GET "/admin/apartments?unassigned=1" "$ADMIN" | jq length) == 1 ]] && check "published apartments without a property manager"
A4=$(req GET "/admin/apartments?unassigned=1" "$ADMIN" | jq -r '.[0].apartment.id')
B=$(req GET /admin/brokers "$ADMIN" | jq -r '.[0].id')
[[ $(req POST "/admin/apartments/$A4/assign" "$ADMIN" "{\"broker_id\":\"$B\"}" | jq -r .status) == listed ]] && check "assign a broker → listed"
RULES=$(req GET /admin/email-rules "$ADMIN"); [[ $(echo "$RULES" | jq length) -ge 15 ]] && check "email notification center lists every event"
req PUT /admin/email-rules "$ADMIN" '[{"event":"deal_stage","role":"owner","enabled":false}]' >/dev/null
[[ $(req GET /admin/email-rules "$ADMIN" | jq '.[] | select(.event=="deal_stage") | .roles.owner.enabled') == false ]] && check "turn an email off"
sleep 1; [[ $(req GET /admin/email-log "$ADMIN" | jq length) -ge 5 ]] && check "emails are logged"
req PUT /admin/settings "$ADMIN" '{"owner_commission_pct":0,"tenant_commission_pct":2.5}' >/dev/null
[[ $(req GET /admin/overview "$ADMIN" | jq .tenant_commission_total) -ge 7200 ]] && check "overview totals the commissions"
echo; echo "All $pass checks passed."
