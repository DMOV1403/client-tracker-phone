import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { blankClient, blankTrip, newTask } from "../../src/model";
import { NeedsPassword, NotABackup, WrongPassword, encrypt, merge, parse, toJson, type Data } from "../../src/backup";
import { fromV1, normClient, normTrip } from "../../src/normalize";

const sample = (): Data => {
  const c = { ...blankClient("Anna Weber"), phone: "+49 170 1234567", birthday: "1984-12-19" };
  const t = { ...blankTrip(c.id), destination: "Lisbon", start: "2027-01-02", end: "2027-01-12", status: "booked" as const, total: 384000, notes: "Ask: sea view?", tasks: [newTask("Send flight times", "2026-12-20")] };
  return { clients: [c], trips: [t] };
};

describe("backup files", () => {
  it("plain backup reads back exactly", async () => {
    const d = sample();
    expect(await parse(toJson(d))).toEqual(d);
  });

  it("any text survives a round trip (property)", async () => {
    await fc.assert(fc.asyncProperty(fc.string({ maxLength: 100 }), fc.string({ maxLength: 500 }), async (name, notes) => {
      const c = normClient({ ...blankClient(name), notes });
      const back = await parse(toJson({ clients: [c], trips: [] }));
      return JSON.stringify(back.clients[0]) === JSON.stringify(c);
    }), { numRuns: 200 });
  });

  it("normalizing twice is the same as once (property)", () => {
    fc.assert(fc.property(fc.anything(), (junk) => {
      const once = normTrip(junk);
      return JSON.stringify(normTrip(once)) === JSON.stringify(once);
    }));
  });

  it("encrypted backup needs the right password", async () => {
    const d = sample();
    const file = await encrypt(toJson(d), "lisbon 2027");
    expect(file).not.toContain("Anna");
    expect(file).not.toContain("1234567");
    await expect(parse(file)).rejects.toBeInstanceOf(NeedsPassword);
    await expect(parse(file, "wrong")).rejects.toBeInstanceOf(WrongPassword);
    expect(await parse(file, "lisbon 2027")).toEqual(d);
  });

  it("refuses files that are not backups", async () => {
    await expect(parse("hello")).rejects.toBeInstanceOf(NotABackup);
    await expect(parse(JSON.stringify({ app: "other", clients: [] }))).rejects.toBeInstanceOf(NotABackup);
  });

  it("reads a backup from the first phone version", async () => {
    const v1 = JSON.stringify({
      app: "client-tracker-phone", version: 1, exported: "2026-12-14T01:00:00.000Z",
      clients: [
        { id: "a1b2c3d4-0000-4000-8000-000000000001", name: "Anna Weber", booking: "VT-482913", destination: "Lisbon", notes: "Ask: sea view?", tasks: [{ id: "task-0001-aaaa", text: "Send times", done: false }], created: "2026-12-10T10:00:00.000Z", updated: "2026-12-11T10:00:00.000Z" },
        { id: "a1b2c3d4-0000-4000-8000-000000000002", name: "Tom Weber", booking: "", destination: "", notes: "Prefers aisle", tasks: [] },
      ],
    });
    const d = await parse(v1);
    expect(d.clients.map((c) => c.name)).toEqual(["Anna Weber", "Tom Weber"]);
    expect(d.trips).toHaveLength(1);
    const t = d.trips[0];
    expect(t.clientId).toBe("a1b2c3d4-0000-4000-8000-000000000001");
    expect(t.status).toBe("booked");
    expect(t.bookings[0].ref).toBe("VT-482913");
    expect(t.notes).toBe("Ask: sea view?");
    expect(t.tasks[0].text).toBe("Send times");
    expect(d.clients[1].notes).toBe("Prefers aisle");
    // Importing the same old file again must not create a second trip.
    const again = await parse(v1);
    expect(merge(d, again).data.trips).toHaveLength(1);
  });

  it("v1 records without trip details become just a client", () => {
    const { trip } = fromV1({ id: "a1b2c3d4-0000-4000-8000-000000000003", name: "Ana" });
    expect(trip).toBeNull();
  });
});

describe("restore merge", () => {
  it("newer changes win, older ones are ignored, new ones are added", () => {
    const ours = sample();
    const theirs: Data = structuredClone(ours);
    theirs.clients[0].phone = "older";
    theirs.clients[0].updated = "2000-01-01T00:00:00.000Z";
    theirs.trips[0].destination = "Porto";
    theirs.trips[0].updated = "2099-01-01T00:00:00.000Z";
    const extra = blankClient("Tom");
    theirs.clients.push(extra);
    const { data, added, updated } = merge(ours, theirs);
    expect(data.clients.find((c) => c.id === ours.clients[0].id)!.phone).toBe("+49 170 1234567");
    expect(data.trips[0].destination).toBe("Porto");
    expect(added).toBe(1);
    expect(updated).toBe(1);
  });

  it("merging the same file twice changes nothing more (property)", () => {
    fc.assert(fc.property(fc.array(fc.string({ maxLength: 20 }), { maxLength: 8 }), (names) => {
      const ours = sample();
      const theirs: Data = { clients: names.map((n) => blankClient(n)), trips: [] };
      const once = merge(ours, theirs).data;
      const twice = merge(once, theirs);
      return twice.added === 0 && twice.updated === 0 && JSON.stringify(twice.data) === JSON.stringify(once);
    }));
  });
});
