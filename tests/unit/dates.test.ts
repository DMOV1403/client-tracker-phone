import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addDays, addMonths, ageOn, daysBetween, isDay, nextBirthday, relDay, today } from "../../src/model";

const pad = (n: number) => String(n).padStart(2, "0");
// Any real calendar day between 1950 and 2099.
const dayArb = fc.date({ min: new Date(Date.UTC(1950, 0, 1)), max: new Date(Date.UTC(2099, 11, 31)), noInvalidDate: true })
  .map((d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`);

describe("calendar days", () => {
  it("accepts only real days", () => {
    expect(isDay("2026-12-14")).toBe(true);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2026-13-01")).toBe(false);
    expect(isDay("2026-1-1")).toBe(false);
    expect(isDay(20261214)).toBe(false);
  });

  it("addDays and daysBetween undo each other (property)", () => {
    fc.assert(fc.property(dayArb, fc.integer({ min: -4000, max: 4000 }), (d, n) => {
      const later = addDays(d, n);
      return isDay(later) && daysBetween(d, later) === n && addDays(later, -n) === d;
    }));
  });

  it("is not shifted by daylight-saving changes in this time zone", () => {
    // Europe switches clocks on 29 Mar and 25 Oct 2026; these must still be 1-day steps.
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
    expect(today(new Date(2026, 2, 29, 0, 30))).toBe("2026-03-29");
    expect(today(new Date(2026, 9, 25, 23, 59))).toBe("2026-10-25");
  });

  it("addMonths clamps to the month's last day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2027-08-31", 6)).toBe("2028-02-29");
    expect(addMonths("2026-12-14", 6)).toBe("2027-06-14");
    expect(addMonths("2026-03-15", -3)).toBe("2025-12-15");
  });

  it("next birthday handles 29 February", () => {
    expect(nextBirthday("1992-02-29", "2027-01-01")).toBe("2027-02-28");
    expect(nextBirthday("1992-02-29", "2028-01-01")).toBe("2028-02-29");
    expect(nextBirthday("1992-02-29", "2027-03-01")).toBe("2028-02-29");
    expect(nextBirthday("1984-12-14", "2026-12-14")).toBe("2026-12-14");
  });

  it("next birthday is never in the past and within a year (property)", () => {
    fc.assert(fc.property(dayArb, dayArb, (b, from) => {
      const next = nextBirthday(b, from);
      return isDay(next) && next >= from && daysBetween(from, next) <= 366 && next.slice(5, 7) === b.slice(5, 7);
    }));
  });

  it("age counts whole years", () => {
    expect(ageOn("1984-12-19", "2026-12-19")).toBe(42);
    expect(ageOn("1984-12-19", "2026-12-18")).toBe(41);
  });

  it("relative day words", () => {
    expect(relDay("2026-12-14", "2026-12-14")).toBe("today");
    expect(relDay("2026-12-15", "2026-12-14")).toBe("tomorrow");
    expect(relDay("2026-12-13", "2026-12-14")).toBe("yesterday");
    expect(relDay("2026-12-24", "2026-12-14")).toBe("in 10 days");
    expect(relDay("2026-12-01", "2026-12-14")).toBe("13 days ago");
  });
});
