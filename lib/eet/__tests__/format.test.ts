import { describe, expect, it } from "vitest";
import { PATTERNS, formatAmount, formatDateTime, parseAmount, uniquenessString } from "../format";

describe("formatAmount (spec §3.3.3.12)", () => {
  it.each([
    [25000, "250.00"],
    [-18720, "-187.20"],
    [56, "0.56"],
    [2045, "20.45"], // not 020.45
    [1025, "10.25"], // not 00010.25
    [0, "0.00"], // not -0.00
    [-0, "0.00"],
    [20, "0.20"], // not .20
    [-10000, "-100.00"], // not -00100.00
    [-50, "-0.50"],
    [-1, "-0.01"],
    [8798800, "87988.00"],
    [9_999_999_999, "99999999.99"],
    [-9_999_999_999, "-99999999.99"],
  ])("%d haléřů → %s", (halere, expected) => {
    const out = formatAmount(halere);
    expect(out).toBe(expected);
    expect(out).toMatch(PATTERNS.castka);
  });

  it("rejects amounts of 100 million CZK or more", () => {
    expect(() => formatAmount(10_000_000_000)).toThrow(RangeError);
    expect(() => formatAmount(-10_000_000_000)).toThrow(RangeError);
  });

  it("rejects non-integer haléře", () => {
    expect(() => formatAmount(12.5)).toThrow(RangeError);
  });
});

describe("parseAmount", () => {
  it.each([
    ["250", 25000],
    ["250.5", 25050],
    ["250.05", 25005],
    ["0.56", 56],
    ["-187.20", -18720],
    ["-0.00", 0],
    ["3264.50", 326450],
  ])("%s → %d", (input, expected) => expect(parseAmount(input)).toBe(expected));

  it.each(["", "1.234", "1,5", "abc", "1e3"])("rejects %j", (input) => {
    expect(() => parseAmount(input)).toThrow(RangeError);
  });
});

describe("formatDateTime (spec §3.3.3.2, Europe/Prague)", () => {
  it.each([
    // spec examples
    ["2027-01-09T03:25:28Z", "2027-01-09T04:25:28+01:00"],
    ["2027-06-09T03:25:28Z", "2027-06-09T05:25:28+02:00"],
    // DST start 2027-03-28 02:00 CET → 03:00 CEST
    ["2027-03-28T00:59:59Z", "2027-03-28T01:59:59+01:00"],
    ["2027-03-28T01:00:00Z", "2027-03-28T03:00:00+02:00"],
    // DST end 2027-10-31 03:00 CEST → 02:00 CET (02:xx occurs twice)
    ["2027-10-31T00:59:59Z", "2027-10-31T02:59:59+02:00"],
    ["2027-10-31T01:00:00Z", "2027-10-31T02:00:00+01:00"],
    // midnight / new year
    ["2026-12-31T23:00:00Z", "2027-01-01T00:00:00+01:00"],
    // milliseconds are truncated
    ["2027-01-09T03:25:28.999Z", "2027-01-09T04:25:28+01:00"],
  ])("%s → %s", (iso, expected) => {
    const out = formatDateTime(new Date(iso));
    expect(out).toBe(expected);
    expect(out).toMatch(PATTERNS.dateTime);
    expect(out).toHaveLength(25);
  });

  it("round-trips to the same instant", () => {
    const d = new Date("2027-07-15T10:11:12Z");
    expect(new Date(formatDateTime(d)).getTime()).toBe(d.getTime());
  });

  it("rejects invalid dates", () => {
    expect(() => formatDateTime(new Date("nope"))).toThrow(RangeError);
  });
});

describe("uniquenessString (spec §4)", () => {
  it("matches the spec example", () => {
    expect(
      uniquenessString({
        eic_popl: "CZ00000019",
        id_jednotky: "243",
        id_pokl: "24/A-6/Brno_2",
        porad_cis: "#135433c/11/2027",
        dat_trzby: "2027-01-09T16:45:36+01:00",
        celk_trzba: "3264.50",
      }),
    ).toBe("CZ00000019|243|24/A-6/Brno_2|#135433c/11/2027|2027-01-09T16:45:36+01:00|3264.50");
  });
});
