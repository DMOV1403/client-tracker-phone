// Storage on the phone only (IndexedDB). Nothing here talks to a network.

export interface Task {
  id: string;
  text: string;
  done: boolean;
  created: string; // ISO time
  doneAt: string | null;
}

export interface Client {
  id: string;
  name: string;
  booking: string;
  destination: string;
  notes: string; // notes and open questions, free text
  tasks: Task[];
  created: string;
  updated: string;
}

const DB = "client-tracker";
const STORE = "clients";

let db: IDBDatabase | null = null;
const all = new Map<string, Client>();

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

/** Open the database and load every client into memory (the list is small). */
export async function open(): Promise<void> {
  db = await new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  const rows = await req(db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<Client[]>);
  all.clear();
  for (const c of rows) all.set(c.id, normalize(c));
}

/** Ask Safari to keep the data even when the phone is short on space. */
export async function keepData(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

function write(c: Client): Promise<unknown> {
  return req(db!.transaction(STORE, "readwrite").objectStore(STORE).put(c));
}

export const list = (): Client[] => [...all.values()];
export const get = (id: string): Client | undefined => all.get(id);

export async function save(c: Client): Promise<void> {
  c.updated = new Date().toISOString();
  all.set(c.id, c);
  await write(c);
}

export async function remove(id: string): Promise<void> {
  all.delete(id);
  await req(db!.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
}

export async function removeAll(): Promise<void> {
  all.clear();
  await req(db!.transaction(STORE, "readwrite").objectStore(STORE).clear());
}

export function blank(): Client {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), name: "", booking: "", destination: "", notes: "", tasks: [], created: now, updated: now };
}

export function newTask(text: string): Task {
  return { id: crypto.randomUUID(), text, done: false, created: new Date().toISOString(), doneAt: null };
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Accept only the fields we know, with sane types and lengths (used for imports too). */
export function normalize(raw: unknown): Client {
  const o = (raw ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  const tasks = Array.isArray(o.tasks) ? o.tasks : [];
  return {
    id: str(o.id, 64) || crypto.randomUUID(),
    name: str(o.name, 200),
    booking: str(o.booking, 100),
    destination: str(o.destination, 200),
    notes: str(o.notes, 100_000),
    tasks: tasks.slice(0, 1000).map((t) => {
      const x = (t ?? {}) as Record<string, unknown>;
      return {
        id: str(x.id, 64) || crypto.randomUUID(),
        text: str(x.text, 500),
        done: x.done === true,
        created: str(x.created, 40) || now,
        doneAt: str(x.doneAt, 40) || null,
      };
    }),
    created: str(o.created, 40) || now,
    updated: str(o.updated, 40) || now,
  };
}

export interface Backup {
  app: "client-tracker-phone";
  version: 1;
  exported: string;
  clients: Client[];
}

export function backup(): Backup {
  return { app: "client-tracker-phone", version: 1, exported: new Date().toISOString(), clients: list() };
}

/** Merge a backup in: a client in both keeps the more recently changed copy. Returns how many changed. */
export async function restore(data: unknown): Promise<number> {
  const b = data as Partial<Backup>;
  if (!b || b.app !== "client-tracker-phone" || !Array.isArray(b.clients)) throw new Error("This is not a Client Tracker backup file");
  let n = 0;
  for (const raw of b.clients) {
    const c = normalize(raw);
    const mine = all.get(c.id);
    if (!mine || c.updated > mine.updated) {
      all.set(c.id, c);
      await write(c);
      n++;
    }
  }
  return n;
}
