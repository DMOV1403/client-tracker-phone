// Builds the Today list from the data. Pure: same data and date, same list.

import { showDay, addDays, addMonths, balanceAmount, balanceDue, daysBetween, isDay, nextBirthday, ageOn, showMoney, type Client, type Trip } from "./model";

export type Kind = "task" | "deposit" | "balance" | "depart" | "passport" | "idcard" | "birthday" | "followup" | "welcome";

export interface Reminder {
  key: string; // stable id, used to dismiss; includes the date so a new date shows again
  kind: Kind;
  date: string;
  title: string;
  detail: string;
  tripId?: string;
  clientId?: string;
  taskId?: string;
  dismissable: boolean;
}

export const AHEAD = 14; // days shown ahead on Today
/** A new passport or ID card can take weeks, so warn about one this many days before the trip. */
export const DOCS_LEAD = 100;

const active = (t: Trip) => t.status === "inquiry" || t.status === "quoted" || t.status === "booked";

export function reminders(clients: Client[], trips: Trip[], now: string, dismissed: Set<string>): Reminder[] {
  const byId = new Map(clients.map((c) => [c.id, c]));
  const out: Reminder[] = [];
  const horizon = addDays(now, AHEAD);
  const tripName = (t: Trip) => {
    const who = byId.get(t.clientId)?.name ?? "Client";
    return t.destination ? `${who} · ${t.destination}` : who;
  };
  const push = (r: Reminder) => {
    if (r.date <= horizon && !dismissed.has(r.key)) out.push(r);
  };

  for (const t of trips) {
    for (const task of t.tasks) {
      if (!task.done && isDay(task.due) && t.status !== "lost") {
        push({ key: `task:${task.id}`, kind: "task", date: task.due, title: task.text, detail: tripName(t), tripId: t.id, taskId: task.id, dismissable: false });
      }
    }
    if (!active(t)) continue;

    if (t.status === "booked" || t.status === "quoted") {
      if (isDay(t.deposit.due) && !t.deposit.paid) {
        push({ key: `deposit:${t.id}:${t.deposit.due}`, kind: "deposit", date: t.deposit.due, title: `Deposit ${showMoney(t.deposit.amount)}`.trim(), detail: tripName(t), tripId: t.id, dismissable: false });
      }
    }
    if (t.status === "booked") {
      const due = balanceDue(t);
      if (isDay(due) && !t.balance.paid) {
        push({ key: `balance:${t.id}:${due}`, kind: "balance", date: due, title: `Final payment ${showMoney(balanceAmount(t))}`.trim(), detail: tripName(t), tripId: t.id, dismissable: false });
      }
      if (isDay(t.start) && t.start >= now) {
        push({ key: `depart:${t.id}:${t.start}`, kind: "depart", date: t.start, title: `Departs to ${t.destination || "trip"}`, detail: byId.get(t.clientId)?.name ?? "", tripId: t.id, dismissable: true });
      }
      const end = isDay(t.end) ? t.end : t.start;
      if (isDay(end) && end < now && daysBetween(end, now) <= 14) {
        push({ key: `welcome:${t.id}`, kind: "welcome", date: addDays(end, 1), title: "Welcome home message", detail: tripName(t), tripId: t.id, dismissable: true });
      }
    }
    if (t.status === "quoted" && daysBetween(t.statusAt, now) >= 3) {
      push({ key: `followup:${t.id}:${t.statusAt}`, kind: "followup", date: addDays(t.statusAt, 3), title: "Follow up on the quote", detail: tripName(t), tripId: t.id, dismissable: true });
    }

    // Documents must stay valid 6 months after the trip ends (common entry rule).
    if (isDay(t.start) && t.start >= now && t.status !== "inquiry") {
      const needUntil = addMonths(isDay(t.end) ? t.end : t.start, 6);
      for (const pid of [t.clientId, ...t.travellers]) {
        const p = byId.get(pid);
        if (!p) continue;
        for (const [kind, exp, label] of [["passport", p.passportExpiry, "Passport"], ["idcard", p.idExpiry, "ID card"]] as const) {
          if (isDay(exp) && exp < needUntil) {
            const expired = exp < now;
            // Show it as soon as the trip is in view, dated so it sorts near the top.
            push({
              key: `${kind}:${p.id}:${t.id}:${exp}`,
              kind,
              date: expired || addDays(t.start, -DOCS_LEAD) < now ? now : addDays(t.start, -DOCS_LEAD),
              title: `${label} ${expired ? "expired" : "expires"} ${showDay(exp, "")}`,
              detail: `${p.name} · ${t.destination || "trip"}`,
              tripId: t.id,
              clientId: p.id,
              dismissable: true,
            });
          }
        }
      }
    }
  }

  for (const c of clients) {
    if (!isDay(c.birthday)) continue;
    const next = nextBirthday(c.birthday, now);
    const age = ageOn(c.birthday, next);
    push({ key: `birthday:${c.id}:${next}`, kind: "birthday", date: next, title: `${c.name}'s birthday`, detail: age > 0 && age < 130 ? `Turns ${age}` : "", clientId: c.id, dismissable: true });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title));
}

export function travellingNow(trips: Trip[], now: string): Trip[] {
  return trips.filter((t) => t.status === "booked" && isDay(t.start) && t.start <= now && now <= (isDay(t.end) ? t.end : t.start));
}

export interface Unfinished { tripId: string; taskId: string; text: string; detail: string; startedAt: string }

/**
 * Tasks she started and has not finished, once the current session is older than
 * `hours` and the task is not snoozed. Oldest first. `hours` 0 turns this off.
 */
export function unfinished(clients: Client[], trips: Trip[], nowMs: number, hours: number): Unfinished[] {
  if (!hours) return [];
  const byId = new Map(clients.map((c) => [c.id, c]));
  const out: Unfinished[] = [];
  for (const t of trips) {
    if (t.status === "lost") continue;
    for (const x of t.tasks) {
      if (x.done || !x.startedAt) continue;
      const started = Date.parse(x.startedAt);
      if (Number.isNaN(started) || nowMs - started < hours * 3600_000) continue;
      if (x.snoozedUntil && Date.parse(x.snoozedUntil) > nowMs) continue;
      const who = byId.get(t.clientId)?.name ?? "Client";
      out.push({ tripId: t.id, taskId: x.id, text: x.text, detail: t.destination ? `${who} · ${t.destination}` : who, startedAt: x.startedAt });
    }
  }
  return out.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
