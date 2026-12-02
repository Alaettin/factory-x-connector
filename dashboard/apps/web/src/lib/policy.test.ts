import { describe, expect, it } from "vitest";
import { liesPolicy, regelSaetze, schreibePolicy } from "./policy.js";

const t = (de: string) => de;

describe("Policy", () => {
  it("liest die Form der Management API", () => {
    const p = {
      "@type": "odrl:Set",
      "odrl:permission": { "odrl:action": { "@id": "odrl:use" } },
      "odrl:prohibition": [],
      "odrl:obligation": [],
    };
    expect(liesPolicy(p)).toEqual({
      typ: "Set",
      regeln: [{ art: "permission", aktion: "use", verknuepfung: "and", bedingungen: [] }],
    });
    expect(regelSaetze(p, t)[0]?.satz).toBe("Erlaubt: use, ohne Bedingung");
  });

  it("liest die Form aus dem Katalog", () => {
    const p = { "@type": "Offer", permission: [{ action: "use" }] };
    expect(liesPolicy(p)?.regeln[0]?.aktion).toBe("use");
  });

  it("liest Bedingungen mit und", () => {
    const p = {
      "@type": "Set",
      "odrl:permission": {
        "odrl:action": { "@id": "odrl:use" },
        "odrl:constraint": {
          "odrl:and": [
            { "odrl:leftOperand": { "@id": "fx-policy:Membership" }, "odrl:operator": { "@id": "odrl:eq" }, "odrl:rightOperand": "active" },
            { "odrl:leftOperand": { "@id": "fx-policy:Purpose" }, "odrl:operator": { "@id": "odrl:isAnyOf" }, "odrl:rightOperand": ["a", "b"] },
          ],
        },
      },
    };
    const m = liesPolicy(p);
    expect(m?.regeln[0]?.bedingungen).toEqual([
      { links: "fx-policy:Membership", operator: "eq", rechts: "active" },
      { links: "fx-policy:Purpose", operator: "isAnyOf", rechts: '["a","b"]' },
    ]);
    expect(regelSaetze(p, t)[0]?.satz).toContain("wenn fx-policy:Membership = active und");
  });

  it("schreibt, was es liest", () => {
    const geschrieben = schreibePolicy({
      typ: "Set",
      regeln: [
        {
          art: "permission",
          aktion: "use",
          verknuepfung: "or",
          bedingungen: [
            { links: "a", operator: "eq", rechts: "1" },
            { links: "b", operator: "isAnyOf", rechts: '["x","y"]' },
          ],
        },
      ],
    });
    expect(geschrieben).toEqual({
      "@type": "Set",
      permission: [
        {
          action: "use",
          constraint: [
            {
              or: [
                { leftOperand: "a", operator: "eq", rightOperand: "1" },
                { leftOperand: "b", operator: "isAnyOf", rightOperand: ["x", "y"] },
              ],
            },
          ],
        },
      ],
      prohibition: [],
      obligation: [],
    });
    expect(liesPolicy(geschrieben)?.regeln[0]?.verknuepfung).toBe("or");
  });

  it("gibt bei Pflichten an Regeln auf, statt sie zu verlieren", () => {
    expect(liesPolicy({ "@type": "Set", permission: [{ action: "use", duty: [{ action: "notify" }] }] })).toBeNull();
  });
});

describe("Praefixe", () => {
  it("meldet unbekannte, laesst bekannte und volle IRIs durch", async () => {
    const { unbekanntePraefixe } = await import("./policy.js");
    const p = (lo: string) => ({ permission: [{ action: "use", constraint: [{ leftOperand: lo, operator: "eq", rightOperand: "x" }] }] });
    expect(unbekanntePraefixe(p("fx-policy:Membership"))).toEqual([]);
    expect(unbekanntePraefixe(p("https://w3id.org/factoryx/policy/v1.0/Membership"))).toEqual([]);
    expect(unbekanntePraefixe(p("foo:Bar"))).toEqual(["foo"]);
  });
});
