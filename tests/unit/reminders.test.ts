import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addDays, blankClient, blankTrip, newTask, type Client, type Trip } from "../../src/model";
import { AHEAD, reminders, travellingNow } from "../../src/reminders";

const NOW = "2026-12-14";
const client = (o: Partial<Client> = {}): Client => ({ ...blankClient("Anna Weber"), ...o });
const trip = (c: Client, o: Partial<Trip> = {}): Trip => ({ ...blankTrip(c.id), destination: "Lisbon", ...o });
const kinds = (r: { kind: string }[]) => r.map((x) => x.kind);

describe("Today reminders", () => {
  it("shows an unpaid deposit and hides it once paid", () => {
    const c = client();
    const t = trip(c, { status: "booked", deposit: { amount: 50000, due: addDays(NOW, 3), paid: false } });
    expect(kinds(reminders([c], [t], NOW, new Set()))).toContain("deposit");
    t.deposit.paid = true;
    expect(kinds(reminders([c], [t], NOW, new Set()))).not.toContain("deposit");
  });

  it("final payment defaults to 30 days before departure", () => {
    const c = client();
    const t = trip(c, { status: "booked", start: addDays(NOW, 40), total: 300000, deposit: { amount: 60000, due: "", paid: true } });
    const bal = reminders([c], [t], NOW, new Set()).find((r) => r.kind === "balance")!;
    expect(bal.date).toBe(addDays(NOW, 10));
    expect(bal.title).toContain("2,400");
  });

  it("keeps things beyond the 14-day window off the list", () => {
    const c = client();
    const t = trip(c, { status: "booked", start: addDays(NOW, AHEAD + 1), balance: { amount: null, due: "", paid: true } });
    expect(kinds(reminders([c], [t], NOW, new Set()))).not.toContain("depart");
  });

  it("dismissing hides one reminder; a new date brings it back", () => {
    const c = client();
    const t = trip(c, { status: "booked", start: addDays(NOW, 5), balance: { amount: null, due: "", paid: true } });
    const r = reminders([c], [t], NOW, new Set()).find((x) => x.kind === "depart")!;
    expect(reminders([c], [t], NOW, new Set([r.key])).some((x) => x.kind === "depart")).toBe(false);
    t.start = addDays(NOW, 6);
    expect(reminders([c], [t], NOW, new Set([r.key])).some((x) => x.kind === "depart")).toBe(true);
  });

  it("asks for a follow-up 3 days after a quote", () => {
    const c = client();
    const t = trip(c, { status: "quoted", statusAt: addDays(NOW, -2) });
    expect(kinds(reminders([c], [t], NOW, new Set()))).not.toContain("followup");
    t.statusAt = addDays(NOW, -3);
    expect(kinds(reminders([c], [t], NOW, new Set()))).toContain("followup");
  });

  it("warns when a passport runs out within 6 months after the trip", () => {
    const tom = client({ name: "Tom Weber", passportExpiry: "2027-04-01" });
    const anna = client({ passportExpiry: "2030-01-01" });
    const t = trip(anna, { status: "booked", travellers: [tom.id], start: addDays(NOW, 10), end: addDays(NOW, 20), balance: { amount: null, due: "", paid: true } });
    const pass = reminders([anna, tom], [t], NOW, new Set()).filter((r) => r.kind === "passport");
    expect(pass).toHaveLength(1);
    expect(pass[0].clientId).toBe(tom.id);
  });

  it("lists birthdays and the coming age", () => {
    const c = client({ birthday: "1984-12-19" });
    const b = reminders([c], [], NOW, new Set()).find((r) => r.kind === "birthday")!;
    expect(b.date).toBe("2026-12-19");
    expect(b.detail).toBe("Turns 42");
  });

  it("ignores tasks of lost trips and done tasks", () => {
    const c = client();
    const done = { ...newTask("Old", NOW), done: true };
    const t = trip(c, { status: "lost", tasks: [newTask("Call back", NOW)] });
    const t2 = trip(c, { status: "booked", tasks: [done] });
    expect(kinds(reminders([c], [t, t2], NOW, new Set()))).not.toContain("task");
  });

  it("knows who is travelling now", () => {
    const c = client();
    const away = trip(c, { status: "booked", start: addDays(NOW, -2), end: addDays(NOW, 3) });
    const home = trip(c, { status: "booked", start: addDays(NOW, -9), end: addDays(NOW, -1) });
    expect(travellingNow([away, home], NOW).map((t) => t.id)).toEqual([away.id]);
  });

  it("is sorted, inside the window, and the same for the same input (property)", () => {
    const tripArb = fc.record({
      offset: fc.integer({ min: -60, max: 90 }),
      len: fc.integer({ min: 0, max: 21 }),
      status: fc.constantFrom("inquiry", "quoted", "booked", "done", "lost" as const),
      depDue: fc.integer({ min: -30, max: 30 }),
      paid: fc.boolean(),
      taskDue: fc.integer({ min: -10, max: 40 }),
    });
    fc.assert(fc.property(fc.array(tripArb, { maxLength: 12 }), (specs) => {
      const c = client({ birthday: "1990-12-20", passportExpiry: "2027-01-10" });
      const trips = specs.map((s) => trip(c, {
        status: s.status, start: addDays(NOW, s.offset), end: addDays(NOW, s.offset + s.len), statusAt: addDays(NOW, -s.len),
        deposit: { amount: 1000, due: addDays(NOW, s.depDue), paid: s.paid }, tasks: [newTask("x", addDays(NOW, s.taskDue))],
      }));
      const a = reminders([c], trips, NOW, new Set());
      const b = reminders([c], trips, NOW, new Set());
      const horizon = addDays(NOW, AHEAD);
      const sorted = a.every((r, i) => i === 0 || a[i - 1].date <= r.date);
      return JSON.stringify(a) === JSON.stringify(b) && sorted && a.every((r) => r.date <= horizon) && new Set(a.map((r) => r.key)).size === a.length;
    }));
  });
});
