// Automatic backup to a private GitHub repository the owner controls.
//
// Everything is encrypted on the phone with the backup password before it leaves,
// so GitHub only ever stores unreadable files. One file per day under backups/;
// older days are never touched, and git keeps every earlier version of each file.
//
// Safety rules:
// - Connecting always reads the newest backup first and merges it in, so a new or
//   empty phone can never overwrite a good backup.
// - An empty app is never backed up.
// - Nothing on GitHub is ever deleted by the app.

import { encrypt, merge, parse, toJson, WrongPassword, type Data } from "./backup";
import { onSaved, replaceAll, setMeta, setSync, setSyncStatus, state, type SyncConfig } from "./store";

export const API = "https://api.github.com";
const DIR = "backups";
const DEBOUNCE_MS = 15_000;

export class SyncError extends Error {}

const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
export const validRepo = (r: string) => REPO_RE.test(r.trim());

function headers(cfg: SyncConfig, raw = false): HeadersInit {
  // Only CORS-allowed headers: GitHub's preflight accepts Authorization and Content-Type.
  return { Authorization: `Bearer ${cfg.token.trim()}`, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" };
}

async function call(cfg: SyncConfig, path: string, init: RequestInit = {}, raw = false): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`${API}/repos/${cfg.repo.trim()}${path}`, { ...init, cache: "no-store", headers: { ...headers(cfg, raw), ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  } catch {
    throw new SyncError("No internet connection");
  }
  if (r.status === 401) throw new SyncError("GitHub did not accept the access token. It may have expired.");
  if (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0") throw new SyncError("GitHub asked to wait a little. Trying again later.");
  if (r.status === 403) throw new SyncError("The access token is not allowed to write to this repository.");
  return r;
}

interface Entry { name: string; sha: string }

async function list(cfg: SyncConfig): Promise<Entry[]> {
  // Read the top folder first: it always exists (the repository has a README), so a
  // first backup doesn't cause a "not found" answer.
  const root = await call(cfg, "/contents/");
  if (root.status === 404) throw new SyncError("Repository not found, or it is empty. Check the name, and create it with a README file.");
  if (!root.ok) throw new SyncError(`GitHub error ${root.status}`);
  const top = (await root.json()) as { name: string; type: string }[];
  if (!Array.isArray(top) || !top.some((i) => i.name === DIR && i.type === "dir")) return [];
  const r = await call(cfg, `/contents/${DIR}`);
  if (!r.ok) throw new SyncError(`GitHub error ${r.status}`);
  const items = (await r.json()) as { name: string; sha: string; type: string }[];
  return items.filter((i) => i.type === "file" && /^\d{4}-\d{2}-\d{2}\.json$/.test(i.name)).map(({ name, sha }) => ({ name, sha })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The newest backup in the repository, decrypted. Null when there is none yet. */
export async function newest(cfg: SyncConfig): Promise<Data | null> {
  const files = await list(cfg);
  const last = files.at(-1);
  if (!last) return null;
  const r = await call(cfg, `/contents/${DIR}/${last.name}`, {}, true);
  if (!r.ok) throw new SyncError(`GitHub error ${r.status}`);
  return parse(await r.text(), cfg.password);
}

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const utf8b64 = (s: string) => {
  const u = new TextEncoder().encode(s);
  let out = "";
  for (let i = 0; i < u.length; i += 0x8000) out += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(out);
};

/** Writes today's encrypted backup. */
export async function upload(cfg: SyncConfig, data: Data): Promise<void> {
  const body = await encrypt(toJson(data), cfg.password);
  const name = `${day()}.json`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const sha = (await list(cfg)).find((f) => f.name === name)?.sha;
    const r = await call(cfg, `/contents/${DIR}/${name}`, {
      method: "PUT",
      body: JSON.stringify({ message: `Backup ${name}`, content: utf8b64(body), ...(sha ? { sha } : {}) }),
    });
    if (r.ok) return;
    // 409/422: the file changed meanwhile (another phone); read its id again and retry once.
    if (r.status !== 409 && r.status !== 422) throw new SyncError(`GitHub error ${r.status}`);
  }
  throw new SyncError("GitHub kept rejecting the backup. Trying again later.");
}

// ---- Running it automatically

let timer = 0;
let running: Promise<void> | null = null;
let again = false;

const isEmpty = () => state.clients.length === 0 && state.trips.length === 0;

/** Backs up now if it is switched on. Never throws; the result shows in More. */
export function backupNow(): Promise<void> {
  clearTimeout(timer);
  if (running) {
    again = true;
    return running;
  }
  const cfg = state.sync;
  if (!cfg || !state.ready || isEmpty()) return Promise.resolve();
  running = upload(cfg, { clients: state.clients, trips: state.trips, currency: state.currency })
    .then(() => setSyncStatus(new Date().toISOString(), ""))
    .catch((e) => setSyncStatus("", e instanceof SyncError ? e.message : "The backup failed. Trying again later."))
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        schedule();
      }
    });
  return running;
}

function schedule() {
  if (!state.sync) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void backupNow(), DEBOUNCE_MS);
}

/** Starts the automatic backup: shortly after every saved change, when the app goes to the background, and once per start. */
export function startSync() {
  onSaved(schedule);
  document.addEventListener("visibilitychange", () => {
    // iOS gives a closing app no background time, so send pending changes right away.
    if (document.visibilityState === "hidden" && timer) void backupNow();
  });
  window.setTimeout(() => void backupNow(), 3000);
}

/** Connects a repository. Reads and merges the newest backup first, then backs up. */
export async function connect(cfg: SyncConfig): Promise<{ added: number; updated: number; found: boolean }> {
  if (!validRepo(cfg.repo)) throw new SyncError("Write the repository as owner/name.");
  if (!cfg.token.trim()) throw new SyncError("Paste the access token.");
  if (cfg.password.length < 8) throw new SyncError("Use a backup password of at least 8 characters.");
  let theirs: Data | null;
  try {
    theirs = await newest(cfg);
  } catch (e) {
    if (e instanceof WrongPassword) throw new SyncError("That password does not open the backups in this repository.");
    throw e;
  }
  let added = 0;
  let updated = 0;
  if (theirs) {
    const m = merge({ clients: state.clients, trips: state.trips }, theirs);
    added = m.added;
    updated = m.updated;
    if (added + updated) replaceAll(m.data.clients, m.data.trips);
    if (theirs.currency && isEmptyBefore(added, updated)) setMeta("currency", theirs.currency);
  }
  await setSync({ repo: cfg.repo.trim(), token: cfg.token.trim(), password: cfg.password });
  await backupNow();
  return { added, updated, found: !!theirs };
}

// A phone that had nothing before takes the currency from the backup.
const isEmptyBefore = (added: number, updated: number) => updated === 0 && added === state.clients.length + state.trips.length;
