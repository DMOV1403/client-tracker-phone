// In-memory copy of everything, saved to IndexedDB on every change.
// The data set is small (hundreds of records), so screens read it directly.

import { useEffect, useState } from "preact/hooks";
import * as db from "./db";
import { nowIso, setCurrency, today, type Client, type Trip } from "./model";

export interface State {
  ready: boolean;
  error: string;
  clients: Client[];
  trips: Trip[];
  dismissed: Set<string>;
  lastBackup: string; // ISO time or ""
  currency: string;
  persisted: boolean;
  /** Automatic backup to a private GitHub repository, or null when it is off. */
  sync: SyncConfig | null;
  /** ISO time of the last automatic backup that reached the repository, or "". */
  syncAt: string;
  /** Why the last automatic backup failed, or "". Kept in memory only. */
  syncError: string;
}

export interface SyncConfig {
  repo: string; // "owner/name"
  token: string;
  password: string;
}

export const state: State = {
  ready: false,
  error: "",
  clients: [],
  trips: [],
  dismissed: new Set(),
  lastBackup: "",
  currency: "EUR",
  persisted: false,
  sync: null,
  syncAt: "",
  syncError: "",
};

// Called after every change that reached the disk; the automatic backup listens here.
const savedListeners = new Set<() => void>();
export const onSaved = (f: () => void) => {
  savedListeners.add(f);
  return () => void savedListeners.delete(f);
};

const subs = new Set<() => void>();
let version = 0;
const emit = () => {
  version++;
  subs.forEach((f) => f());
};

/** Call `f` after every change to the data. Returns the unsubscribe. */
export const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** Re-render the calling component whenever the data changes. */
export function useStore(): State {
  const [seen, set] = useState(version);
  useEffect(() => {
    const f = () => set(version);
    subs.add(f);
    // A change may have landed between the first render and this subscription.
    if (version !== seen) f();
    return () => void subs.delete(f);
  }, []);
  return state;
}

// Screens read "today" while drawing. Draw again when the app comes back from the
// background and just after midnight, so dates and overdue marks stay right.
let midnight = 0;
function watchDay() {
  clearTimeout(midnight);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  midnight = window.setTimeout(() => {
    emit();
    watchDay();
  }, next.getTime() - now.getTime());
}

export let blocked = false;

export async function init() {
  db.onBlocked(() => {
    blocked = true;
    emit();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      emit();
      watchDay();
    }
  });
  watchDay();
  try {
    const { clients, trips, meta } = await db.loadAll();
    state.clients = clients;
    state.trips = trips;
    state.dismissed = new Set(Array.isArray(meta.dismissed) ? (meta.dismissed as string[]).filter((k) => typeof k === "string").slice(-2000) : []);
    state.lastBackup = typeof meta.lastBackup === "string" ? meta.lastBackup : "";
    state.currency = typeof meta.currency === "string" ? meta.currency : "EUR";
    const sc = meta.sync as Partial<SyncConfig> | undefined;
    state.sync = sc && typeof sc.repo === "string" && typeof sc.token === "string" && typeof sc.password === "string" ? { repo: sc.repo, token: sc.token, password: sc.password } : null;
    state.syncAt = typeof meta.syncAt === "string" ? meta.syncAt : "";
    setCurrency(state.currency);
    state.ready = true;
  } catch (e) {
    state.error = e instanceof Error ? e.message : String(e);
  }
  emit();
  state.persisted = await db.keepData();
  emit();
}

// Every change lands in memory first, so the next edit always starts from the latest
// data (two quick edits can never overwrite each other). The disk write starts at once:
// waiting for earlier writes would leave a gap in which closing the app loses the edit.
// IndexedDB itself runs write transactions in the order they were started.
let queue: Promise<unknown> = Promise.resolve();
function persist(write: () => Promise<void>): Promise<boolean> {
  const run = write().then(
    () => {
      savedListeners.forEach((f) => f());
      return true;
    },
    () => {
      toast("Could not save. Is the phone storage full?");
      return false;
    },
  );
  queue = Promise.all([queue, run]);
  return run;
}
const commit = (p: Parameters<typeof db.write>[0]) => persist(() => db.write(p));

/** Resolves once every change made so far is on disk. */
export const settled = () => queue.then(() => undefined);

export const clientById = (id: string) => state.clients.find((c) => c.id === id);
export const tripById = (id: string) => state.trips.find((t) => t.id === id);
export const tripsOf = (clientId: string) =>
  state.trips.filter((t) => t.clientId === clientId || t.travellers.includes(clientId));

function put<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list[i] = item;
  else list.push(item);
}

// Store changes are synchronous for the screens: memory and the redraw happen at once and
// the disk write runs behind them. A screen must never wait for the disk before moving
// focus, navigating or closing a sheet, or it acts on whatever the user did meanwhile.
export function saveClient(c: Client) {
  const next = { ...c, updated: nowIso() };
  put(state.clients, next);
  emit();
  void commit({ clients: [next] });
  return next;
}

export function saveTrip(t: Trip) {
  const prev = tripById(t.id);
  const next = { ...t, updated: nowIso() };
  if (prev && prev.status !== t.status) next.statusAt = today();
  put(state.trips, next);
  emit();
  void commit({ trips: [next] });
  return next;
}

/** Saves a new client and their first trip together. */
export function saveNew(c: Client, t: Trip) {
  const stamp = nowIso();
  const nc = { ...c, updated: stamp };
  const nt = { ...t, clientId: nc.id, updated: stamp };
  const isNewClient = !clientById(c.id);
  if (isNewClient) state.clients.push(nc);
  state.trips.push(nt);
  emit();
  void commit({ clients: isNewClient ? [nc] : [], trips: [nt] });
  return nt;
}

export function deleteTrip(id: string) {
  state.trips = state.trips.filter((t) => t.id !== id);
  emit();
  void commit({ deleteTrips: [id] });
}

/** Deletes a client, the trips they lead, and removes them from other trips. */
export function deleteClient(id: string) {
  const led = state.trips.filter((t) => t.clientId === id).map((t) => t.id);
  const touched = state.trips
    .filter((t) => t.clientId !== id && t.travellers.includes(id))
    .map((t) => ({ ...t, travellers: t.travellers.filter((x) => x !== id), updated: nowIso() }));
  state.clients = state.clients.filter((c) => c.id !== id);
  state.trips = state.trips.filter((t) => !led.includes(t.id)).map((t) => touched.find((x) => x.id === t.id) ?? t);
  emit();
  void commit({ deleteClients: [id], deleteTrips: led, trips: touched });
}

export function dismiss(key: string) {
  state.dismissed.add(key);
  emit();
  void commit({ meta: { dismissed: [...state.dismissed].slice(-2000) } });
}

export function undismiss(key: string) {
  state.dismissed.delete(key);
  emit();
  void commit({ meta: { dismissed: [...state.dismissed].slice(-2000) } });
}

export function setMeta(k: "lastBackup" | "currency", v: string) {
  state[k] = v;
  if (k === "currency") setCurrency(v);
  emit();
  void commit({ meta: { [k]: v } });
}

/** Settings for the automatic backup (null turns it off). */
export function setSync(cfg: SyncConfig | null) {
  state.sync = cfg;
  state.syncError = "";
  emit();
  return persist(() => db.write({ meta: { sync: cfg } }));
}

export function setSyncStatus(at: string, error: string) {
  state.syncError = error;
  if (at) state.syncAt = at;
  emit();
  if (at) void db.write({ meta: { syncAt: at } }).catch(() => {});
}

export function replaceAll(clients: Client[], trips: Trip[]) {
  state.clients = clients;
  state.trips = trips;
  emit();
  void commit({ clients, trips });
}

export function wipeAll() {
  state.clients = [];
  state.trips = [];
  state.dismissed = new Set();
  state.lastBackup = "";
  state.currency = "EUR";
  state.sync = null;
  state.syncAt = "";
  state.syncError = "";
  setCurrency("EUR");
  emit();
  void persist(() => db.wipe());
}

// ---- Toast (status line at the bottom). Announced to screen readers via role=status.

let toastTimer = 0;
export let toastText = "";
let toastUndo: (() => void) | null = null;
export const toastAction = () => toastUndo;

/** Runs the toast's undo once and closes the toast, so a second tap does nothing. */
export function runUndo() {
  const f = toastUndo;
  toastUndo = null;
  toastText = "";
  clearTimeout(toastTimer);
  emit();
  f?.();
}

export function toast(text: string, undo?: () => void) {
  toastText = text;
  toastUndo = undo ?? null;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastText = "";
    toastUndo = null;
    emit();
  }, undo ? 5000 : 2600);
  emit();
}
