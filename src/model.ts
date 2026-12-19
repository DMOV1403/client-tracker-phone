// Data model, dates and money. Plain functions, no DOM, so they are unit-tested.

export type Status = "inquiry" | "quoted" | "booked" | "done" | "lost";
export const STATUSES: Status[] = ["inquiry", "quoted", "booked", "done", "lost"];
export const STATUS_LABEL: Record<Status, string> = {
  inquiry: "Inquiry",
  quoted: "Quote sent",
  booked: "Booked",
  done: "Done",
  lost: "Lost",
};

export type BookingType = "flight" | "hotel" | "package" | "cruise" | "car" | "transfer" | "insurance" | "other";
export const BOOKING_TYPES: BookingType[] = ["package", "flight", "hotel", "cruise", "car", "transfer", "insurance", "other"];
export const BOOKING_LABEL: Record<BookingType, string> = {
  flight: "Flight",
  hotel: "Hotel",
  package: "Package",
  cruise: "Cruise",
  car: "Car",
  transfer: "Transfer",
  insurance: "Insurance",
  other: "Other",
};

export type Insurance = "" | "offered" | "taken" | "declined";

export interface Task {
  id: string;
  text: string;
  due: string; // YYYY-MM-DD or ""
  done: boolean;
  doneAt: string; // ISO time or ""
  created: string;
  startedAt: string; // ISO time she started working on it, "" when not in progress
  workedMs: number; // time spent on it in earlier sessions (before the last pause)
  snoozedUntil: string; // ISO time; no "unfinished" reminder before this
}

export interface Booking {
  id: string;
  type: BookingType;
  supplier: string;
  ref: string; // confirmation / booking number
}

export interface Payment {
  amount: number | null; // cents
  due: string; // YYYY-MM-DD or ""
  paid: boolean;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  email: string;
  birthday: string; // YYYY-MM-DD or ""
  passportExpiry: string;
  idExpiry: string;
  prefs: string;
  notes: string;
  created: string;
  updated: string;
}

export interface Trip {
  id: string;
  clientId: string;
  travellers: string[]; // other client ids travelling along
  destination: string;
  start: string;
  end: string;
  status: Status;
  statusAt: string; // YYYY-MM-DD the status last changed
  bookings: Booking[];
  total: number | null; // cents
  deposit: Payment;
  balance: Payment; // due "" means: 30 days before start
  sicherungsschein: boolean;
  insurance: Insurance;
  commission: number | null; // cents
  commissionReceived: boolean;
  notes: string;
  tasks: Task[];
  created: string;
  updated: string;
}

export const uid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

// ---- Dates. Always local calendar days as "YYYY-MM-DD"; never parsed as UTC instants.

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDay(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = DAY_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function today(now = new Date()): string {
  return fmtDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function fmtDay(y: number, m: number, d: number) {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// Day arithmetic in UTC on the calendar numbers only, so DST never shifts a day.
function toNum(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}
function fromNum(n: number) {
  const t = new Date(n * 86400000);
  return fmtDay(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const addDays = (day: string, n: number) => fromNum(toNum(day) + n);
export const daysBetween = (from: string, to: string) => toNum(to) - toNum(from);

export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return fmtDay(ny, nm, Math.min(d, last));
}

/** Next date (today or later) this birthday falls on. 29 Feb falls on 28 Feb in other years. */
export function nextBirthday(birthday: string, from: string): string {
  const [, m, d] = birthday.split("-").map(Number);
  const y = Number(from.slice(0, 4));
  for (const year of [y, y + 1]) {
    const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const day = fmtDay(year, m, Math.min(d, last));
    if (day >= from) return day;
  }
  return fmtDay(y + 1, m, d);
}

export function ageOn(birthday: string, on: string): number {
  const [by, bm, bd] = birthday.split("-").map(Number);
  const [y, m, d] = on.split("-").map(Number);
  // Same rule as nextBirthday: 29 Feb counts as 28 Feb in years without one.
  const day = Math.min(bd, new Date(Date.UTC(y, bm, 0)).getUTCDate());
  return y - by - (m < bm || (m === bm && d < day) ? 1 : 0);
}

/** "Fri 14 Mar" or "14 Mar 2027" when not this year. */
export function showDay(day: string, now = today()): string {
  if (!isDay(day)) return "";
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const sameYear = day.slice(0, 4) === now.slice(0, 4);
  return dt.toLocaleDateString(undefined, sameYear
    ? { weekday: "short", day: "numeric", month: "short" }
    : { day: "numeric", month: "short", year: "numeric" });
}

export function showRange(start: string, end: string, now = today()): string {
  if (!isDay(start)) return "";
  if (!isDay(end) || end === start) return showDay(start, now);
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const thisYear = start.slice(0, 4) === now.slice(0, 4) && end.slice(0, 4) === now.slice(0, 4);
  const f = new Intl.DateTimeFormat(undefined, thisYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
  // "14 – 18 Dec" / "Dec 14 – 18": the platform knows how to shorten a range in each language.
  return f.formatRange(new Date(sy, sm - 1, sd), new Date(ey, em - 1, ed));
}

/** "today", "tomorrow", "in 5 days", "3 days ago". */
export function relDay(day: string, now = today()): string {
  const n = daysBetween(now, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

// ---- Money, kept in whole cents.

let currency = "EUR";
export const setCurrency = (c: string) => {
  currency = /^[A-Z]{3}$/.test(c) ? c : "EUR";
};
export const getCurrency = () => currency;

export function showMoney(cents: number | null): string {
  if (cents === null) return "";
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
}

/** Reads "1.234,50", "1,234.50", "1234.5", "€ 1 234" and similar. Returns cents or null. */
export function parseMoney(input: string): number | null {
  let s = input.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return null;
  const neg = s.startsWith("-");
  s = s.replace(/-/g, "");
  const lastSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  let whole = s;
  let frac = "";
  // A separator followed by 1-2 digits at the end is the decimal mark; otherwise it groups thousands.
  if (lastSep >= 0 && s.length - lastSep - 1 <= 2 && s.length - lastSep - 1 > 0) {
    whole = s.slice(0, lastSep);
    frac = s.slice(lastSep + 1);
  }
  whole = whole.replace(/[.,]/g, "");
  if (whole.length > 10) return null;
  const cents = Number(whole || "0") * 100 + Number(frac.padEnd(2, "0") || "0");
  return Number.isFinite(cents) ? (neg ? -cents : cents) : null;
}

/** Number for an input field: "1234,50" style using the device's decimal mark. */
export function moneyInput(cents: number | null): string {
  if (cents === null) return "";
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: cents % 100 ? 2 : 0, useGrouping: false }).format(cents / 100);
}

// ---- Trip helpers

export const balanceDue = (t: Trip): string => t.balance.due || (isDay(t.start) ? addDays(t.start, -30) : "");

export const balanceAmount = (t: Trip): number | null =>
  t.balance.amount ?? (t.total !== null ? t.total - (t.deposit.amount ?? 0) : null);

/** What the trip is doing right now, taking the dates into account. */
export function phase(t: Trip, now = today()): Status | "travelling" | "back" {
  if (t.status === "booked" && isDay(t.start)) {
    const end = isDay(t.end) ? t.end : t.start;
    if (t.start <= now && now <= end) return "travelling";
    if (end < now) return "back";
  }
  return t.status;
}

export function blankClient(name = ""): Client {
  const t = nowIso();
  return { id: uid(), name, phone: "", email: "", birthday: "", passportExpiry: "", idExpiry: "", prefs: "", notes: "", created: t, updated: t };
}

export function blankTrip(clientId: string): Trip {
  const t = nowIso();
  return {
    id: uid(),
    clientId,
    travellers: [],
    destination: "",
    start: "",
    end: "",
    status: "inquiry",
    statusAt: today(),
    bookings: [],
    total: null,
    deposit: { amount: null, due: "", paid: false },
    balance: { amount: null, due: "", paid: false },
    sicherungsschein: false,
    insurance: "",
    commission: null,
    commissionReceived: false,
    notes: "",
    tasks: [],
    created: t,
    updated: t,
  };
}

export function newTask(text: string, due = ""): Task {
  return { id: uid(), text, due, done: false, doneAt: "", created: nowIso(), startedAt: "", workedMs: 0, snoozedUntil: "" };
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = [...parts[0]][0] ?? "";
  const last = parts.length > 1 ? [...parts[parts.length - 1]][0] ?? "" : "";
  return (first + last).toUpperCase();
}

/** Lowercase, no accents, no spaces or dashes: "VT-48 29" matches "vt4829". */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[\s\-_/.]/g, "");
}
