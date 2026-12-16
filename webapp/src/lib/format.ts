// Money and date formatting (ported from Shattab's lib/format.ts).
import type { Lang } from '@/i18n';

/** 14500 → "14,500" (English digits in both languages, like Shattab). */
export function num(v: number): string {
  const n = Math.round(Math.abs(v));
  return (v < 0 ? '-' : '') + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "EGP 14,500" / "14,500 ج.م" */
export function money(lang: Lang, v: number): string {
  return lang === 'ar' ? `${num(v)} ج.م` : `EGP ${num(v)}`;
}

/** "EGP 14,500 / month" */
export function perMonth(lang: Lang, v: number): string {
  return lang === 'ar' ? `${num(v)} ج.م / شهر` : `EGP ${num(v)} / month`;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export function parseIsoDate(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addMonths(iso: string, n: number): string {
  const d = parseIsoDate(iso)!;
  return isoDate(new Date(d.getFullYear(), d.getMonth() + n, d.getDate()));
}

/** "1 Dec 2026" / "1 ديسمبر 2026" */
export function dateLabel(lang: Lang, value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? (parseIsoDate(value) ?? new Date(value)) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return `${d.getDate()} ${(lang === 'ar' ? MONTHS_AR : MONTHS_EN)[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Dec 2026" */
export function monthLabel(lang: Lang, value: string): string {
  const d = parseIsoDate(value);
  if (!d) return value;
  return `${(lang === 'ar' ? MONTHS_AR : MONTHS_EN)[d.getMonth()]} ${d.getFullYear()}`;
}

/** Whole days from today to the date (negative when past). */
export function daysUntil(iso: string): number {
  const d = parseIsoDate(iso)!;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

export function englishDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

export const digitsOnly = (s: string) => englishDigits(s).replace(/\D/g, '');
