// Backup files. Plain JSON, or encrypted with a password (AES-GCM, key from PBKDF2).

import type { Client, Trip } from "./model";
import { fromV1, normClient, normTrip } from "./normalize";

const APP = "client-tracker-phone";
const ITER = 600_000;

export interface Data {
  /** Display currency, kept with the backup so amounts come back in the same one. */
  currency?: string;
  clients: Client[];
  trips: Trip[];
}

export function toJson(d: Data): string {
  return JSON.stringify({ app: APP, version: 2, exported: new Date().toISOString(), currency: d.currency, clients: d.clients, trips: d.trips });
}

function b64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(password: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encrypt(json: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await key(password, salt, ITER);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(json)));
  return JSON.stringify({ app: APP, encrypted: "AES-GCM", kdf: "PBKDF2-SHA256", iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(ct) });
}

export class NeedsPassword extends Error {}
export class WrongPassword extends Error {}
export class NotABackup extends Error {}
/** The file is encrypted, but parts of it are missing or broken. */
export class Damaged extends Error {}

/** Reads a backup file (v1 or v2, plain or encrypted). Throws the errors above. */
export async function parse(text: string, password?: string): Promise<Data> {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text);
  } catch {
    throw new NotABackup();
  }
  if (!o || typeof o !== "object" || o.app !== APP) throw new NotABackup();
  if (o.encrypted) {
    if (!password) throw new NeedsPassword();
    let salt: Uint8Array, iv: Uint8Array, data: Uint8Array;
    try {
      [salt, iv, data] = [unb64(String(o.salt)), unb64(String(o.iv)), unb64(String(o.data))];
    } catch {
      throw new Damaged();
    }
    if (salt.length < 8 || iv.length !== 12 || data.length < 17) throw new Damaged();
    const iter = typeof o.iter === "number" && o.iter >= 100_000 && o.iter <= 5_000_000 ? o.iter : ITER;
    let plain: ArrayBuffer;
    try {
      const k = await key(password, salt, iter);
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, k, data as BufferSource);
    } catch {
      // AES-GCM cannot tell a wrong password from a changed file; a wrong password is far likelier.
      throw new WrongPassword();
    }
    return parse(new TextDecoder().decode(plain));
  }
  const rawClients = Array.isArray(o.clients) ? o.clients.slice(0, 5000) : [];
  if (o.version === 1) {
    const clients: Client[] = [];
    const trips: Trip[] = [];
    for (const raw of rawClients) {
      const { client, trip } = fromV1(raw);
      clients.push(client);
      if (trip) trips.push(trip);
    }
    return { clients, trips };
  }
  const rawTrips = Array.isArray(o.trips) ? o.trips.slice(0, 20000) : [];
  const currency = typeof o.currency === "string" && /^[A-Z]{3}$/.test(o.currency) ? o.currency : undefined;
  return { clients: rawClients.map(normClient), trips: rawTrips.map(normTrip), currency };
}

/** Merge: a record from the file replaces ours only if it was changed more recently. */
export function merge(ours: Data, theirs: Data): { data: Data; added: number; updated: number } {
  let added = 0;
  let updated = 0;
  const mergeList = <T extends { id: string; updated: string }>(a: T[], b: T[]) => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) {
      const have = map.get(x.id);
      if (!have) {
        map.set(x.id, x);
        added++;
      } else if (x.updated > have.updated) {
        map.set(x.id, x);
        updated++;
      }
    }
    return [...map.values()];
  };
  const clients = mergeList(ours.clients, theirs.clients);
  const trips = mergeList(ours.trips, theirs.trips);
  return { data: { clients, trips }, added, updated };
}

export function fileName(now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `client-tracker-backup-${d}.json`;
}
