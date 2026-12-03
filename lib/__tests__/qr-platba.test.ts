import { describe, expect, it } from "vitest";
import { formatAccount, formatIban, isValidIban, normalizeAccount, spayd, variableSymbol } from "../qr-platba";

describe("QR Platba", () => {
  it.each([
    // Česká spořitelna example account from the ČNB/ČBA documentation
    ["19-2000145399/0800", "CZ6508000000192000145399"],
    ["2000145399/0800", "CZ7908000000002000145399"],
    ["CZ65 0800 0000 1920 0014 5399", "CZ6508000000192000145399"],
  ])("normalizes %s", (input, iban) => {
    expect(normalizeAccount(input)).toBe(iban);
    expect(isValidIban(iban)).toBe(true);
  });

  it.each(["", "124/0800", "2000145398/0800", "19-2000145399/080", "CZ6508000000192000145398", "hello"])(
    "rejects %j",
    (input) => expect(normalizeAccount(input)).toBeNull(),
  );

  it("formats an IBAN in groups of four", () => {
    expect(formatIban("CZ6508000000192000145399")).toBe("CZ65 0800 0000 1920 0014 5399");
  });

  it("shows a Czech IBAN in the domestic format", () => {
    expect(formatAccount("CZ6508000000192000145399")).toBe("19-2000145399/0800");
    expect(formatAccount("CZ7908000000002000145399")).toBe("2000145399/0800");
    expect(formatAccount("SK3112000000198742637541")).toBe("SK31 1200 0000 1987 4263 7541");
  });

  it("builds a SPAYD string without diacritics or asterisks", () => {
    expect(
      spayd({ iban: "CZ6508000000192000145399", amountCzk: "1200.50", vs: "20270042", message: "Účtenka 2027/0042 *test*", recipient: "Soňa Skoupá" }),
    ).toBe("SPD*1.0*ACC:CZ6508000000192000145399*AM:1200.50*CC:CZK*RN:Sona Skoupa*MSG:Uctenka 2027/0042 test*X-VS:20270042");
  });

  it("derives the variable symbol from the receipt number", () => {
    expect(variableSymbol("2027/0042")).toBe("20270042");
    expect(variableSymbol("2027/12345678")).toBeUndefined();
  });
});
