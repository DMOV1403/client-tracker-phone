// Start/pause fields, the unfinished-task rule, the nudge rule, the numbers and the calendar file.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { blankTrip, type Task, type Trip } from "../../src/model";
import { normTask, normTrip } from "../../src/normalize";
import { unfinished } from "../../src/reminders";
import { taskStats, showDuration } from "../../src/stats";
import { nudgeDue, HOUR_MS } from "../../src/water";
import { icsFor } from "../../src/ics";

const at = (d: number, h = 12, m = 0) => new Date(2026, 11, d, h, m).getTime();
const iso = (ms: number) => new Date(ms).toISOString();
const task = (o: Partial<Task>): Task => ({ id: `task-${Math.random().toString(36).slice(2, 10)}`, text: "x", due: "", done: false, doneAt: "", created: iso(at(1)), startedAt: "", workedMs: 0, snoozedUntil: "", ...o });
const trip = (tasks: Task[], o: Partial<Trip> = {}): Trip => ({ ...blankTrip("c-12345678"), destination: "Lisbon", tasks, ...o });

describe("task fields", () => {
  it("loads older tasks without the new fields as not started", () => {
    const old = { id: "task-00000001", text: "Call hotel", due: "2026-12-20", done: false, doneAt: "", created: "2026-12-01T00:00:00.000Z" };
    const t = normTask(old);
    expect(t).toMatchObject({ text: "Call hotel", startedAt: "", workedMs: 0, snoozedUntil: "" });
  });
  it("keeps the new fields through save and load", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e10 }), fc.integer({ min: 1, max: 2e12 }), (worked, when) => {
        const t = task({ startedAt: iso(when), workedMs: worked, snoozedUntil: iso(when + 1000) });
        const back = normTrip(JSON.parse(JSON.stringify(trip([t])))).tasks[0];
        return back.startedAt === t.startedAt && back.workedMs === worked && back.snoozedUntil === t.snoozedUntil;
      }),
    );
  });
  it("drops nonsense in the new fields", () => {
    const t = normTask({ id: "task-00000001", text: "a", startedAt: "soon", workedMs: -5, snoozedUntil: 12 });
    expect(t).toMatchObject({ startedAt: "", workedMs: 0, snoozedUntil: "" });
    expect(normTask({ id: "task-00000002", text: "b", done: true, doneAt: iso(at(2)), startedAt: iso(at(2)) }).startedAt).toBe("");
  });
});

describe("unfinished tasks", () => {
  const started = task({ text: "Quote for Weber", startedAt: iso(at(10, 9)) });
  it("appear once the session is older than the chosen hours", () => {
    expect(unfinished([], [trip([started])], at(10, 10, 59), 2)).toHaveLength(0);
    expect(unfinished([], [trip([started])], at(10, 11), 2)).toHaveLength(1);
  });
  it("are off when hours is 0, and skip done, snoozed and lost-trip tasks", () => {
    expect(unfinished([], [trip([started])], at(11), 0)).toHaveLength(0);
    expect(unfinished([], [trip([{ ...started, done: true }])], at(11), 2)).toHaveLength(0);
    expect(unfinished([], [trip([{ ...started, snoozedUntil: iso(at(11, 13)) }])], at(11, 12), 2)).toHaveLength(0);
    expect(unfinished([], [trip([{ ...started, snoozedUntil: iso(at(11, 13)) }])], at(11, 13, 1), 2)).toHaveLength(1);
    expect(unfinished([], [trip([started], { status: "lost" })], at(11), 2)).toHaveLength(0);
  });
});

describe("task nudge", () => {
  it("nudges a task once, then again only after the chosen hours", () => {
    expect(nudgeDue(["a"], {}, at(10), 2)).toEqual(["a"]);
    expect(nudgeDue(["a"], { a: at(10) }, at(10, 13, 59), 2)).toEqual([]);
    expect(nudgeDue(["a"], { a: at(10) }, at(10, 14), 2)).toEqual(["a"]);
    expect(nudgeDue(["a"], {}, at(10), 0)).toEqual([]);
  });
  it("never nudges the same task twice within the chosen hours", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.integer({ min: 0, max: 1e12 }), fc.double({ min: 0, max: 0.999, noNaN: true }), (h, last, f) =>
        nudgeDue(["a"], { a: last }, last + Math.floor(f * h * HOUR_MS), h).length === 0,
      ),
    );
  });
});

describe("task numbers", () => {
  const done = (d: number, o: Partial<Task> = {}) => task({ done: true, doneAt: iso(at(d, 15)), ...o });
  it("counts done per day, this week against last week, and the streak", () => {
    const s = taskStats([trip([done(14), done(14), done(13), done(12), done(5), task({}), task({ startedAt: iso(at(14, 9)) }), task({ due: "2026-12-01" })])], at(14, 18));
    expect(s.doneToday).toBe(2);
    expect(s.doneWeek).toBe(4);
    expect(s.doneLastWeek).toBe(1);
    expect(s.streak).toBe(3);
    expect(s.week.map((d) => d.done)).toEqual([0, 0, 0, 0, 1, 1, 2]);
    expect(s.open).toBe(3);
    expect(s.inProgress).toBe(1);
    expect(s.overdue).toBe(1);
  });
  it("keeps a streak alive until the end of today", () => {
    expect(taskStats([trip([done(13), done(12)])], at(14, 8)).streak).toBe(2);
    expect(taskStats([trip([done(12)])], at(14, 8)).streak).toBe(0);
  });
  it("works out on-time share and average time spent", () => {
    const s = taskStats([trip([done(10, { due: "2026-12-10", workedMs: 30 * 60000 }), done(12, { due: "2026-12-11", workedMs: 90 * 60000 })])], at(14));
    expect(s.onTime).toBe(0.5);
    expect(s.avgWorkedMs).toBe(60 * 60000);
  });
  it("week always has 7 days and the done counts add up", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 20 }), { maxLength: 40 }), (days) => {
        const s = taskStats([trip(days.map((d) => done(d)))], at(20, 23));
        return s.week.length === 7 && s.week.reduce((n, d) => n + d.done, 0) === s.doneWeek && s.doneToday <= s.doneWeek;
      }),
    );
  });
  it("shows durations in words", () => {
    expect(showDuration(20_000)).toBe("1 min");
    expect(showDuration(45 * 60000)).toBe("45 min");
    expect(showDuration(130 * 60000)).toBe("2 h 10 min");
    expect(showDuration(120 * 60000)).toBe("2 h");
  });
});

describe("calendar alert file", () => {
  it("has one event at 9:00 with an alert, and escapes text", () => {
    const text = icsFor("Call TUI; ask, about seats", "Anna Weber · Lisbon", "2026-12-20", "u1", new Date(Date.UTC(2026, 11, 14)));
    expect(text).toContain("BEGIN:VEVENT");
    expect(text).toContain("BEGIN:VALARM");
    expect(text).toContain("TRIGGER:PT0M");
    expect(text).toContain("SUMMARY:Call TUI\; ask\\, about seats");
    expect(text).toContain(`DTSTART:${new Date(2026, 11, 20, 9).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`);
    for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it("folds long lines", () => {
    const text = icsFor("ü".repeat(200), "", "2026-12-20", "u2");
    expect(text.split("\r\n").filter((l) => l.startsWith(" ")).length).toBeGreaterThan(1);
  });
});

describe("task progress in backups", () => {
  it("keeps start, time spent and snooze through an encrypted backup and a restore", async () => {
    const { encrypt, merge, parse, toJson } = await import("../../src/backup");
    const t = task({ text: "Quote", startedAt: iso(at(10, 9)), workedMs: 42 * 60000, snoozedUntil: iso(at(10, 13)) });
    const file = await encrypt(toJson({ clients: [], trips: [trip([t])], currency: "EUR" }), "harbour-light-42");
    const back = await parse(file, "harbour-light-42");
    const { data } = merge({ clients: [], trips: [] }, back);
    expect(data.trips[0].tasks[0]).toMatchObject({ startedAt: t.startedAt, workedMs: t.workedMs, snoozedUntil: t.snoozedUntil });
  });
});
