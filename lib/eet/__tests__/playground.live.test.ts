// Real calls to the EET Playground. Opt-in: EET_LIVE=1 pnpm test
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENDPOINTS, loadP12, submitTrzba } from "..";

const creds = loadP12(readFileSync(join(__dirname, "fixtures", "CA_EET-Playground-CZ00000019.p12")), "aaaa1111");
const base = { eic: "CZ00000019", idJednotky: 21, idPokl: "TEST", totalHalere: 123450 };

describe.runIf(process.env.EET_LIVE === "1")("EET Playground (live)", () => {
  it("verification mode returns kod 0", async () => {
    const r = await submitTrzba({
      input: { ...base, firstSend: true, verification: true, poradCis: `LIVE/${Date.now()}`, soldAt: new Date() },
      credentials: creds,
      endpoint: ENDPOINTS.playground,
    });
    expect(r.raw.xGlobalTransactionId).toBeTruthy();
    expect(r.outcome).toBe("verified");
  });

  it("a sale gets a POK ending in -ff, and a resend of the same sale is accepted again", async () => {
    const sale = { ...base, poradCis: `LIVE/${Date.now()}`, soldAt: new Date() };
    const first = await submitTrzba({ input: { ...sale, firstSend: true }, credentials: creds, endpoint: ENDPOINTS.playground });
    expect(first.outcome).toBe("confirmed");
    expect(first.result.kind === "ok" && first.result.pok).toMatch(/-ff$/);

    const resend = await submitTrzba({ input: { ...sale, firstSend: false }, credentials: creds, endpoint: ENDPOINTS.playground });
    expect(resend.outcome).toBe("confirmed");
    expect(resend.built.uuid).not.toBe(first.built.uuid);
    expect(resend.built.uniqueKey).toBe(first.built.uniqueKey);
  });
});
