// Turns anything read from storage or a backup file into well-formed records.
// Unknown fields are dropped, strings are length-capped, bad dates become "".

import {
  BOOKING_TYPES, STATUSES, isDay, uid, nowIso, today,
  type Booking, type BookingType, type Client, type Insurance, type Payment, type Status, type Task, type Trip,
} from "./model";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const day = (v: unknown) => (isDay(v) ? v : "");
const bool = (v: unknown) => v === true;
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : nowIso());
const time = (v: unknown) => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : "");
const id = (v: unknown) => (typeof v === "string" && /^[\w-]{8,64}$/.test(v) ? v : uid());
const cents = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && Math.abs(v) < 1e12 ? v : null);
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);

// Storage limits. Each is at least what the first version allowed and what the inputs let
// you type (they use the same numbers), so loading or upgrading never cuts text short.
export const MAX = { short: 200, task: 2000, note: 100_000, tasks: 1000, bookings: 200, travellers: 100 } as const;

export function normTask(v: unknown): Task {
  const o = obj(v);
  const done = bool(o.done);
  return {
    id: id(o.id),
    text: str(o.text, MAX.task),
    due: day(o.due),
    done,
    doneAt: done && typeof o.doneAt === "string" ? o.doneAt : "",
    created: iso(o.created),
    // Added in v2.2. Older saved data and backups have none of these, and load as "not started".
    startedAt: done ? "" : time(o.startedAt),
    workedMs: typeof o.workedMs === "number" && Number.isFinite(o.workedMs) && o.workedMs > 0 ? Math.min(Math.round(o.workedMs), 1e11) : 0,
    snoozedUntil: done ? "" : time(o.snoozedUntil),
  };
}

function normBooking(v: unknown): Booking {
  const o = obj(v);
  const type = (BOOKING_TYPES as string[]).includes(o.type as string) ? (o.type as BookingType) : "other";
  return { id: id(o.id), type, supplier: str(o.supplier, MAX.short), ref: str(o.ref, MAX.short) };
}

function normPayment(v: unknown): Payment {
  const o = obj(v);
  return { amount: cents(o.amount), due: day(o.due), paid: bool(o.paid) };
}

export function normClient(v: unknown): Client {
  const o = obj(v);
  return {
    id: id(o.id),
    name: str(o.name, MAX.short).trim() || "Unnamed client",
    phone: str(o.phone, MAX.short),
    email: str(o.email, MAX.short),
    birthday: day(o.birthday),
    passportExpiry: day(o.passportExpiry),
    idExpiry: day(o.idExpiry),
    prefs: str(o.prefs, MAX.note),
    notes: str(o.notes, MAX.note),
    created: iso(o.created),
    updated: iso(o.updated),
  };
}

export function normTrip(v: unknown): Trip {
  const o = obj(v);
  const status = (STATUSES as string[]).includes(o.status as string) ? (o.status as Status) : "inquiry";
  const insurance = (["", "offered", "taken", "declined"] as string[]).includes(o.insurance as string) ? (o.insurance as Insurance) : "";
  const start = day(o.start);
  let end = day(o.end);
  if (start && end && end < start) end = "";
  return {
    id: id(o.id),
    clientId: typeof o.clientId === "string" ? o.clientId.slice(0, 64) : "",
    travellers: list(o.travellers, MAX.travellers).filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 64)),
    destination: str(o.destination, MAX.short),
    start,
    end,
    status,
    statusAt: day(o.statusAt) || today(),
    bookings: list(o.bookings, MAX.bookings).map(normBooking),
    total: cents(o.total),
    deposit: normPayment(o.deposit),
    balance: normPayment(o.balance),
    sicherungsschein: bool(o.sicherungsschein),
    insurance,
    commission: cents(o.commission),
    commissionReceived: bool(o.commissionReceived),
    notes: str(o.notes, MAX.note),
    tasks: list(o.tasks, MAX.tasks).map(normTask),
    created: iso(o.created),
    updated: iso(o.updated),
  };
}

/**
 * The first phone version stored one flat record per client:
 * { id, name, booking, destination, notes, tasks }. Split it into a client and,
 * when it held any trip details, one trip carrying the booking number and tasks.
 */
export function fromV1(v: unknown): { client: Client; trip: Trip | null } {
  const o = obj(v);
  const booking = str(o.booking, MAX.short).trim();
  const destination = str(o.destination, MAX.short).trim();
  const tasks = list(o.tasks, MAX.tasks).map(normTask);
  const hasTrip = Boolean(booking || destination || tasks.length);
  // v1 notes were "notes and questions" about that booking, so they move with the trip.
  const client = normClient({ id: o.id, name: o.name, notes: hasTrip ? "" : o.notes, created: o.created, updated: o.updated });
  if (!hasTrip) return { client, trip: null };
  const trip = normTrip({
    // Ids derived from the client's, so importing the same old backup twice does not duplicate trips.
    id: `${client.id}-t1`,
    clientId: client.id,
    destination,
    status: booking ? "booked" : "inquiry",
    bookings: booking ? [{ id: `${client.id}-b1`, type: "other", supplier: "", ref: booking }] : [],
    notes: o.notes,
    tasks,
    created: client.created,
    updated: client.updated,
  });
  return { client, trip };
}
