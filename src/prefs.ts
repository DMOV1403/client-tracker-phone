// Settings for this phone only (notes and reminders). Kept in localStorage, not in
// backups: they are about this device, and a restore should not change them.

import { useEffect, useState } from "preact/hooks";

export interface Prefs {
  love: boolean; // "I love you" when the app opens
  water: boolean; // hourly water reminder
  nudgeHours: number; // remind about a started, unfinished task after this many hours; 0 = off
  from: number; // reminders only between these hours
  until: number;
}

export const DEFAULTS: Prefs = { love: true, water: true, nudgeHours: 2, from: 8, until: 22 };
export const NUDGE_CHOICES = [0, 1, 2, 4, 8];
const KEY = "ct-prefs";

function read(): Prefs {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    const hour = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 24 ? (v as number) : d);
    const from = hour(o.from, DEFAULTS.from);
    const until = hour(o.until, DEFAULTS.until);
    return {
      love: typeof o.love === "boolean" ? o.love : DEFAULTS.love,
      water: typeof o.water === "boolean" ? o.water : DEFAULTS.water,
      nudgeHours: NUDGE_CHOICES.includes(o.nudgeHours as number) ? (o.nudgeHours as number) : DEFAULTS.nudgeHours,
      from: from < until ? from : DEFAULTS.from,
      until: from < until ? until : DEFAULTS.until,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let current = read();
const subs = new Set<() => void>();
export const prefs = () => current;

export function setPrefs(p: Partial<Prefs>) {
  current = { ...current, ...p };
  if (current.from >= current.until) current.until = Math.min(24, current.from + 1);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: works until the app closes */
  }
  subs.forEach((f) => f());
}

export function usePrefs(): Prefs {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  return current;
}

export const awake = (nowMs: number, p = current) => {
  const h = new Date(nowMs).getHours();
  return h >= p.from && h < p.until;
};
