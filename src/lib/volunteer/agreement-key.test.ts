import { describe, expect, it } from "vitest";
import { agreementKey } from "./agreement-key";

describe("agreementKey", () => {
  it("makes a slug the database accepts, unique among existing keys", () => {
    expect(agreementKey("Food Distribution — Partner Agreement", [])).toBe("food_distribution_partner_agreement");
    expect(agreementKey("Volunteer agreement", ["volunteer_agreement"])).toBe("volunteer_agreement_2");
    expect(agreementKey("2027 waiver", [])).toBe("agreement_2027_waiver");
    expect(agreementKey("Exención de responsabilidad", [])).toBe("exencion_de_responsabilidad");
    expect(agreementKey("!!!", [])).toBe("agreement");
    for (const key of ["food_distribution_partner_agreement", "agreement_2027_waiver", "agreement"]) expect(key).toMatch(/^[a-z][a-z0-9_]{1,40}$/);
  });
});
