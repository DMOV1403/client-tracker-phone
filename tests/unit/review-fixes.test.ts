// Regression tests for the independent review (Dec 14 2026).
import { describe, expect, it } from "vitest";
import { addDays, ageOn, blankClient, blankTrip } from "../../src/model";
import { Damaged, WrongPassword, encrypt, parse, toJson } from "../../src/backup";
import { MAX, fromV1, normClient, normTrip } from "../../src/normalize";
import { reminders } from "../../src/reminders";

const NOW = "2026-12-14";

describe("long text is never cut on load", () => {
  it("keeps 2,500 characters of preferences and 30,000 of notes", () => {
    const c = { ...blankClient("Anna"), prefs: "p".repeat(2500), notes: "n".repeat(30000) };
    const back = normClient(JSON.parse(JSON.stringify(c)));
    expect(back.prefs.length).toBe(2500);
    expect(back.notes.length).toBe(30000);
  });

  it("keeps a long task and many tasks on a trip", () => {
    const t = blankTrip("c-12345678");
    t.tasks = Array.from({ length: 600 }, (_, i) => ({ id: `task-${String(i).padStart(6, "0")}`, text: "x".repeat(450), due: "", done: false, doneAt: "", created: "2026-12-01T00:00:00.000Z" })) as unknown as typeof t.tasks; // the older shape, without the v2.2 fields
    const back = normTrip(JSON.parse(JSON.stringify(t)));
    expect(back.tasks).toHaveLength(600);
    expect(back.tasks[0].text.length).toBe(450);
  });

  it("the first-version upgrade keeps everything v1 allowed", () => {
    const v1 = { id: "6f1c2a9e-1111-4222-8333-444455556666", name: "N".repeat(200), booking: "VT-1", destination: "D".repeat(200), notes: "q".repeat(100_000), tasks: Array.from({ length: 1000 }, (_, i) => ({ id: `t-${String(i).padStart(8, "0")}`, text: "t".repeat(500), done: false })) };
    const { client, trip } = fromV1(v1);
    expect(client.name.length).toBe(200);
    expect(trip!.destination.length).toBe(200);
    expect(trip!.notes.length).toBe(100_000);
    expect(trip!.tasks).toHaveLength(1000);
    expect(trip!.tasks[999].text.length).toBe(500);
  });

  it("storage limits are at least the v1 limits", () => {
    expect(MAX.note).toBeGreaterThanOrEqual(100_000);
    expect(MAX.task).toBeGreaterThanOrEqual(500);
    expect(MAX.tasks).toBeGreaterThanOrEqual(1000);
    expect(MAX.short).toBeGreaterThanOrEqual(200);
  });
});

describe("dates", () => {
  it("someone born on 29 Feb turns a year older on 28 Feb in other years", () => {
    expect(ageOn("2000-02-29", "2027-02-28")).toBe(27);
    expect(ageOn("2000-02-29", "2027-02-27")).toBe(26);
    expect(ageOn("2000-02-29", "2028-02-28")).toBe(27);
    expect(ageOn("2000-02-29", "2028-02-29")).toBe(28);
  });
});

describe("passport warnings", () => {
  it("show on Today about three months before the trip, in time to renew", () => {
    const c = { ...blankClient("Tom Weber"), passportExpiry: "2027-04-01" };
    const t = { ...blankTrip(c.id), status: "booked" as const, start: addDays(NOW, 70), end: addDays(NOW, 80), balance: { amount: null, due: "", paid: true } };
    const r = reminders([c], [t], NOW, new Set()).filter((x) => x.kind === "passport");
    expect(r).toHaveLength(1);
  });
});

describe("backup files", () => {
  it("carry the currency", async () => {
    const back = await parse(toJson({ clients: [], trips: [], currency: "CHF" }));
    expect(back.currency).toBe("CHF");
  });

  it("a damaged encrypted file says so instead of 'wrong password'", async () => {
    const file = JSON.parse(await encrypt(toJson({ clients: [], trips: [] }), "test-pass-123"));
    file.data = "%%%not base64%%%";
    await expect(parse(JSON.stringify(file), "test-pass-123")).rejects.toBeInstanceOf(Damaged);
    const short = { ...file, iv: btoa("abc") };
    await expect(parse(JSON.stringify(short), "test-pass-123")).rejects.toBeInstanceOf(Damaged);
  });

  it("a wrong password is still reported as one", async () => {
    const file = await encrypt(toJson({ clients: [], trips: [] }), "test-pass-123");
    await expect(parse(file, "nope-nope-nope")).rejects.toBeInstanceOf(WrongPassword);
  });
});
