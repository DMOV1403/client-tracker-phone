// IndexedDB on this phone. The only place data is ever stored.

import type { Client, Trip } from "./model";
import { fromV1, normClient, normTrip } from "./normalize";

const NAME = "client-tracker"; // same database as the first version, upgraded in place
const VERSION = 2;

let dbp: Promise<IDBDatabase> | null = null;

/** Called when an older copy of the app (another tab) holds the data open and the upgrade waits. */
let blockedHandler: () => void = () => {};
export const onBlocked = (f: () => void) => void (blockedHandler = f);

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((ok, fail) => {
    tx.oncomplete = () => ok();
    tx.onabort = tx.onerror = () => fail(tx.error ?? new Error("Saving failed"));
  });
}

export function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((ok, fail) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      const tx = r.transaction!;
      if (e.oldVersion < 1) db.createObjectStore("clients", { keyPath: "id" });
      if (e.oldVersion < 2) {
        const trips = db.createObjectStore("trips", { keyPath: "id" });
        db.createObjectStore("meta");
        // Version 1 kept booking number, destination and tasks on the client. Move them into a trip.
        if (e.oldVersion === 1) {
          // Keep the old records exactly as they were, as a safety copy.
          const originals: unknown[] = [];
          const cur = tx.objectStore("clients").openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) {
              tx.objectStore("meta").put(originals, "v1Original");
              return;
            }
            originals.push(c.value);
            const { client, trip } = fromV1(c.value);
            client.id = c.value.id;
            if (trip) {
              trip.clientId = client.id;
              trips.put(trip);
            }
            c.update(client);
            c.continue();
          };
        }
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => {
        db.close();
        dbp = null;
      };
      db.onclose = () => {
        dbp = null;
      };
      ok(db);
    };
    r.onerror = () => {
      dbp = null;
      fail(r.error);
    };
    // Blocked is not a failure: the open finishes once the other copy closes. Say so meanwhile.
    r.onblocked = () => blockedHandler();
  });
  return dbp;
}

export async function loadAll(): Promise<{ clients: Client[]; trips: Trip[]; meta: Record<string, unknown> }> {
  const db = await open();
  const tx = db.transaction(["clients", "trips", "meta"]);
  const [clients, trips, keys, values] = await Promise.all([
    req(tx.objectStore("clients").getAll()),
    req(tx.objectStore("trips").getAll()),
    req(tx.objectStore("meta").getAllKeys()),
    req(tx.objectStore("meta").getAll()),
  ]);
  const meta: Record<string, unknown> = {};
  keys.forEach((k, i) => (meta[String(k)] = values[i]));
  return { clients: clients.map(normClient), trips: trips.map(normTrip), meta };
}

export async function write(changes: {
  clients?: Client[];
  trips?: Trip[];
  deleteClients?: string[];
  deleteTrips?: string[];
  meta?: Record<string, unknown>;
}): Promise<void> {
  const db = await open();
  const tx = db.transaction(["clients", "trips", "meta"], "readwrite");
  const cs = tx.objectStore("clients");
  const ts = tx.objectStore("trips");
  const ms = tx.objectStore("meta");
  changes.clients?.forEach((c) => cs.put(c));
  changes.trips?.forEach((t) => ts.put(t));
  changes.deleteClients?.forEach((id) => cs.delete(id));
  changes.deleteTrips?.forEach((id) => ts.delete(id));
  for (const [k, v] of Object.entries(changes.meta ?? {})) ms.put(v, k);
  // Commit now rather than when the browser gets round to it, in case the app is closed next.
  tx.commit?.();
  await done(tx);
}

export async function wipe(): Promise<void> {
  const db = await open();
  const tx = db.transaction(["clients", "trips", "meta"], "readwrite");
  tx.objectStore("clients").clear();
  tx.objectStore("trips").clear();
  tx.objectStore("meta").clear();
  tx.commit?.();
  await done(tx);
}

/** Ask the phone not to clear this app's data when space runs low. */
export async function keepData(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}
