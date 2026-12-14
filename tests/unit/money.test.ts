import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { moneyInput, parseMoney, setCurrency, showMoney } from "../../src/model";

describe("money", () => {
  it("reads German and English amounts", () => {
    const cases: [string, number | null][] = [
      ["1.234,50", 123450], ["1,234.50", 123450], ["1234.5", 123450], ["1234,5", 123450],
      ["€ 1 234", 123400], ["1.234", 123400], ["1,234", 123400], ["3840", 384000], ["0,99", 99],
      [".5", 50], ["12.345.678,90", 1234567890], ["-20", -2000], ["", null], ["abc", null], ["€", null],
    ];
    for (const [input, cents] of cases) expect(parseMoney(input), input).toBe(cents);
  });

  it("rejects absurd lengths", () => {
    expect(parseMoney("12345678901234")).toBeNull();
  });

  it("reads back what a German or US price looks like (property)", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 9_999_999_99 }), (cents) => {
      const de = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2 }).format(cents / 100);
      const us = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2 }).format(cents / 100);
      return parseMoney(de) === cents && parseMoney(us) === cents;
    }));
  });

  it("the edit field text reads back to the same cents (property)", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 9_999_999_99 }), (cents) => parseMoney(moneyInput(cents)) === cents));
  });

  it("shows the chosen currency and refuses junk codes", () => {
    setCurrency("CHF");
    expect(showMoney(1050)).toContain("CHF");
    setCurrency("<script>");
    expect(showMoney(1050)).toContain("€");
    expect(showMoney(null)).toBe("");
  });
});
