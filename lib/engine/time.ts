const IST_MS = 19_800_000;
const DAY_MS = 86_400_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,]\d{1,9})?)?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/i;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export const NOW = Date.parse("2027-01-06T10:30:00+05:30");
export const NOW_ISO = "2027-01-06T10:30:00+05:30";

function utc(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number | null {
  const ms = Date.UTC(y, mo - 1, d, h, mi, s);
  const back = new Date(ms);
  const same = back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d;
  return same && h < 24 && mi < 60 && s < 60 ? ms : null;
}

function offsetMs(text: string | undefined): number | null {
  if (text === undefined) return IST_MS;
  if (text.toUpperCase() === "Z") return 0;
  const digits = text.slice(1).replace(":", "");
  const hours = Number(digits.slice(0, 2));
  const minutes = digits.length > 2 ? Number(digits.slice(2)) : 0;
  if (hours > 23 || minutes > 59) return null;
  return (text[0] === "-" ? -1 : 1) * (hours * 60 + minutes) * 60_000;
}

export function parseTime(text: unknown): number | null {
  const m = typeof text === "string" ? ISO.exec(text.trim()) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
  const ms = utc(y, mo, d, h, mi, s);
  const offset = offsetMs(m[7]);
  return ms === null || offset === null ? null : ms - offset;
}

export function parseDay(text: unknown): number | null {
  const m = typeof text === "string" ? DAY.exec(text) : null;
  const ms = m ? utc(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  return ms === null ? null : ms / DAY_MS;
}

export function dayOf(ms: number): number {
  return Math.floor((ms + IST_MS) / DAY_MS);
}

export function isoDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function parts(ms: number): { y: number; mo: number; d: number; h: number; mi: number } {
  const date = new Date(ms + IST_MS);
  return { y: date.getUTCFullYear(), mo: date.getUTCMonth(), d: date.getUTCDate(), h: date.getUTCHours(), mi: date.getUTCMinutes() };
}

const two = (n: number): string => String(n).padStart(2, "0");

export function istStamp(ms: number): string {
  const p = parts(ms);
  return `${p.y}-${two(p.mo + 1)}-${two(p.d)} ${two(p.h)}:${two(p.mi)}`;
}

export function dayName(ms: number): string {
  const p = parts(ms);
  return `${p.d} ${MONTHS[p.mo]}`;
}

export function dayNameOf(day: number): string {
  return dayName(day * DAY_MS - IST_MS);
}

export function clock24(ms: number): string {
  const p = parts(ms);
  return `${dayName(ms)}, ${two(p.h)}:${two(p.mi)}`;
}

export function plainTime(ms: number): string {
  const p = parts(ms);
  const hour = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${p.d} ${MONTHS[p.mo]} ${p.y}, ${hour}:${two(p.mi)} ${p.h < 12 ? "am" : "pm"}`;
}

export function plainTimeText(text: unknown): string {
  const ms = parseTime(text);
  if (ms !== null) return plainTime(ms);
  return text === undefined || text === null ? "None" : String(text);
}

export function inr(amount: number): string {
  const [whole, fraction] = String(amount).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `₹${grouped}${fraction ? `.${fraction}` : ""}`;
}

export function inrText(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? inr(value) : value === undefined || value === null ? "None" : String(value);
}
