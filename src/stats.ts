// To-do numbers for the Tasks tab. Pure: same trips and time, same numbers. Nothing is stored.

import { addDays, daysBetween, today, type Task, type Trip } from "./model";

export interface DayCount { day: string; done: number }
export interface Stats {
  open: number;
  inProgress: number;
  overdue: number;
  doneToday: number;
  doneWeek: number; // last 7 days, today included
  doneLastWeek: number; // the 7 days before that
  week: DayCount[]; // the last 7 days, oldest first
  streak: number; // days in a row with at least one task done, ending today (or yesterday)
  onTime: number | null; // share of tasks with a due date done on or before it, last 30 days
  avgWorkedMs: number | null; // average time spent on tasks that were timed, last 30 days
}

export const dayOf = (iso: string) => today(new Date(iso));

/** Time spent so far, including a session that is still running. */
export const worked = (t: Task, nowMs: number) => t.workedMs + (t.startedAt ? Math.max(0, nowMs - Date.parse(t.startedAt)) : 0);

export function taskStats(trips: Trip[], nowMs: number): Stats {
  const now = today(new Date(nowMs));
  const live = trips.filter((t) => t.status !== "lost");
  const all = live.flatMap((t) => t.tasks);
  const open = all.filter((x) => !x.done);
  const done = all.filter((x) => x.done && x.doneAt && !Number.isNaN(Date.parse(x.doneAt)));
  const perDay = new Map<string, number>();
  for (const x of done) {
    const d = dayOf(x.doneAt);
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const count = (from: number, to: number) => {
    let n = 0;
    for (let i = from; i <= to; i++) n += perDay.get(addDays(now, -i)) ?? 0;
    return n;
  };
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(now, i - 6);
    return { day, done: perDay.get(day) ?? 0 };
  });
  let streak = 0;
  let d = perDay.has(now) ? now : addDays(now, -1);
  while (perDay.has(d)) {
    streak++;
    d = addDays(d, -1);
  }
  const recent = done.filter((x) => {
    const age = daysBetween(dayOf(x.doneAt), now);
    return age >= 0 && age < 30;
  });
  const dated = recent.filter((x) => x.due);
  const timed = recent.filter((x) => x.workedMs > 0);
  return {
    open: open.length,
    inProgress: open.filter((x) => x.startedAt).length,
    overdue: open.filter((x) => x.due && x.due < now).length,
    doneToday: count(0, 0),
    doneWeek: count(0, 6),
    doneLastWeek: count(7, 13),
    week,
    streak,
    onTime: dated.length ? dated.filter((x) => dayOf(x.doneAt) <= x.due).length / dated.length : null,
    avgWorkedMs: timed.length ? timed.reduce((n, x) => n + x.workedMs, 0) / timed.length : null,
  };
}

/** "45 min", "2 h 10 min". */
export function showDuration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
