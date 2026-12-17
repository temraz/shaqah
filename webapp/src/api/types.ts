// Shapes the Shaqah API returns (backend/internal/app). Field names follow the JSON.

export type Role = 'owner' | 'tenant' | 'broker' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
}

export type ApartmentStatus = 'draft' | 'awaiting_broker' | 'listed' | 'rented' | 'paused';

export interface ApartmentInput {
  unit_type: string;
  area_name: string;
  area_short: string;
  address_kind: string;
  address: string;
  lat: number | null;
  lng: number | null;
  sqm: number | null;
  floor: number | null;
  beds: number;
  baths: number;
  receptions: number;
  balconies: number;
  furnishing: string;
  kitchen: string;
  amenities: string[];
  rent: number | null;
  deposit_months: number;
  min_contract: string;
  pay_every: string;
  available_from: string;
  suits: string[];
  pets: boolean;
  description: string;
  photos: string[];
}

export interface Apartment extends ApartmentInput {
  id: string;
  owner_id: string;
  broker_id: string | null;
  status: ApartmentStatus;
  created_at: string;
  /** Commission rates stamped when the apartment was created (% of a year's rent). */
  owner_commission_pct: number;
  tenant_commission_pct: number;
  views: number;
}

export type VisitStatus = 'new' | 'confirmed' | 'done' | 'cancelled';

export interface Visit {
  id: string;
  apartment_id: string;
  tenant_id: string;
  date: string;
  slot: string;
  note: string;
  status: VisitStatus;
  created_at: string;
  opportunity_id: string | null;
}

export const STAGES = ['Visit scheduled', 'Visited', 'Negotiating', 'Won', 'Lost'] as const;
export type Stage = (typeof STAGES)[number];
/** Stages shown as board columns. Lost deals live on their own page. */
export const BOARD_STAGES: Stage[] = ['Visit scheduled', 'Visited', 'Negotiating', 'Won'];

export interface OppNote {
  at: string;
  text: string;
}

export interface Opportunity {
  id: string;
  apartment_id: string;
  broker_id: string;
  tenant_id: string;
  visit_id: string;
  stage: Stage;
  offered_rent: number | null;
  lost_reason: string;
  lost_at: string | null;
  created_at: string;
  updated_at: string;
  tenant_name: string;
  tenant_phone: string;
  visit_date: string;
  visit_slot: string;
  notes: OppNote[];
  contract: { id: string; status: ContractStatus } | null;
  commission_proof: CommissionProof | null;
}

export interface CommissionPart {
  amount: number;
  method: string;
  files: { name: string; url: string }[];
}

/** the platform commission is paid by both sides: one proof each (the owner's only when the owner rate is above 0). */
export interface CommissionProof {
  tenant: CommissionPart | null;
  owner: CommissionPart | null;
  amount: number;
  note: string;
  at: string;
  by: string;
}

export interface DealCommission {
  rent: number;
  tenant_pct: number;
  owner_pct: number;
  tenant: number;
  owner: number;
  total: number;
}

export interface Board {
  requests: { visit: Visit; tenant_name: string }[];
  opportunities: Opportunity[];
}

export type ContractStatus = 'draft' | 'active' | 'ended';

export interface InventoryItem {
  id: string;
  name: string;
  qty: number;
  condition: string;
  value: number;
  invoice: string; // file name; an item with one counts as verified
  invoice_url: string;
}

export interface Contract {
  id: string;
  apartment_id: string;
  owner_id: string;
  tenant_id: string | null;
  broker_id: string | null;
  opportunity_id: string | null;
  status: ContractStatus;
  tenant_name: string; // as written in the contract: full name as on the ID
  tenant_label: string; // for screens: the contract name, or the account name while it is blank
  tenant_phone: string;
  tenant_id_no: string;
  tenant_address: string;
  landlord_name: string;
  landlord_id_no: string;
  landlord_address: string;
  unit_desc: string;
  court: string;
  pay_every: string; // payment plan: Monthly, Every 3 months or Every 6 months
  signed_files: { name: string; url: string }[]; // the signed lease, needed to close the deal
  signed_at: string;
  checkin: CheckinArea[]; // move-in report (annex 2) // the competent court named in the jurisdiction clause
  start: string;
  end: string;
  months: number;
  rent: number;
  deposit: number | null; // null until filled in (drafts start blank)
  pay_day: number | null;
  increase_pct: number | null;
  utilities: string[];
  notice_days: number | null;
  late_months: number | null;
  file_url: string;
  file_name: string;
  sent_to_owner: boolean;
  updated_by: string | null;
  updated_by_name: string | null;
  owner_commission_pct: number | null;
  tenant_commission_pct: number | null;
  owner_commission: number | null;
  tenant_commission: number | null;
  created_at: string;
  inventory: InventoryItem[];
}

export type PaymentStatus = 'paid' | 'pending' | 'due' | 'late' | 'upcoming';

export interface ProofFile {
  name: string;
  url: string;
}

export interface PaymentClaim {
  method: string;
  note: string;
  at: string;
  files: ProofFile[];
}

export interface RentPayment {
  id: string;
  contract_id: string;
  due: string;
  amount: number;
  paid_at: string | null;
  method: string;
  status: PaymentStatus;
  claim: PaymentClaim | null;
  proof: PaymentClaim | null;
  rejected: { at: string; text: string } | null;
}

export interface MoveIn {
  rent: number;
  first_months: number;
  first: number;
  deposit: number;
  commission_pct: number;
  commission: number;
  total: number;
}

export interface Notification {
  id: string;
  event: string;
  title: string;
  body: string;
  title_ar: string;
  body_ar: string;
  link: string;
  read: boolean;
  at: string;
}

export interface Settings {
  owner_commission_pct: number;
  tenant_commission_pct: number;
  dev_mode?: boolean; // only in GET /config: the test server shows demo sign-in buttons
}

/** One room or area in the move-in report. */
export interface CheckinArea {
  id: string;
  area: string;
  condition: string;
  notes: string;
  photos: string[];
}
