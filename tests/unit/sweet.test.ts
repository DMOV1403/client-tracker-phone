// The hourly water reminder rule.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { HOUR_MS, waterDue } from "../../src/water";

const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m).getTime();

describe("water reminder", () => {
  it("is not due the very first time", () => {
    expect(waterDue(at(12), null)).toBe(false);
  });
  it("is due one hour after the last one, in the daytime", () => {
    expect(waterDue(at(12), at(11))).toBe(true);
    expect(waterDue(at(12), at(11, 1))).toBe(false);
  });
  it("stays quiet at night", () => {
    expect(waterDue(at(23), at(20))).toBe(false);
    expect(waterDue(at(3), at(1))).toBe(false);
    expect(waterDue(at(7, 59), at(6))).toBe(false);
    expect(waterDue(at(8), at(6))).toBe(true);
  });
  it("never fires twice within an hour", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 0, max: HOUR_MS - 1 }), (last, gap) => !waterDue(last + gap, last)),
    );
  });
});
