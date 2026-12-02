import { useT } from "../lib/einstellungen.js";
import { OPERATOREN, regelSaetze, type PolicyModell, type Regel } from "../lib/policy.js";
import { Feld, Knopf, cn } from "./basis.js";
import { Auswahl, Feldgruppe } from "./formular.js";

/** Die Regeln einer Policy als Saetze, mit Farbe je Art. */
export function PolicyLesbar({ policy, kompakt = false }: { policy: unknown; kompakt?: boolean }) {
  const t = useT();
  const saetze = regelSaetze(policy, t);
  if (saetze.length === 0) {
    return <span className="text-[13px] text-text-hinweis">{t("Keine Regeln", "No rules")}</span>;
  }
  return (
    <ul className={cn("flex flex-col", kompakt ? "gap-0.5" : "gap-1.5")}>
      {saetze.map((s, i) => (
        <li key={i} className={cn("flex items-start gap-2", kompakt ? "text-[13px]" : "text-[14px]")}>
          <span
            aria-hidden="true"
            className={cn(
              "mt-1.5 size-2 shrink-0 rounded-full",
              s.art === "permission" ? "bg-primaer" : s.art === "prohibition" ? "bg-fehler" : "bg-warnung",
            )}
          />
          <span className="min-w-0 break-words">{s.satz}</span>
        </li>
      ))}
    </ul>
  );
}

/** Strukturierter Editor: Regeln mit Aktion und Bedingungen. */
export function PolicyEditor({ wert, aufWert }: { wert: PolicyModell; aufWert: (m: PolicyModell) => void }) {
  const t = useT();
  const setzeRegel = (i: number, teil: Partial<Regel>) => {
    aufWert({ ...wert, regeln: wert.regeln.map((r, j) => (j === i ? { ...r, ...teil } : r)) });
  };
  const artText = {
    permission: t("Erlaubnis", "Permission"),
    prohibition: t("Verbot", "Prohibition"),
    obligation: t("Pflicht", "Obligation"),
  };

  return (
    <div className="flex flex-col gap-4">
      {wert.regeln.length === 0 && (
        <p className="text-[13px] text-text-hinweis">
          {t(
            "Keine Regeln: die Policy erlaubt nichts ausdrücklich. Für ein offenes Angebot eine Erlaubnis „use“ ohne Bedingung anlegen.",
            "No rules: the policy grants nothing explicitly. For an open offer, add a permission “use” without constraints.",
          )}
        </p>
      )}
      {wert.regeln.map((r, i) => (
        <div
          key={i}
          className={cn(
            "flex flex-col gap-3 border border-linie p-4",
            r.art === "permission" ? "border-l-4 border-l-primaer" : r.art === "prohibition" ? "border-l-4 border-l-fehler" : "border-l-4 border-l-warnung",
          )}
        >
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <Feldgruppe label={t("Art", "Kind")}>
              <Auswahl
                value={r.art}
                onChange={(e) => {
                  setzeRegel(i, { art: e.target.value as Regel["art"] });
                }}
              >
                {(["permission", "prohibition", "obligation"] as const).map((a) => (
                  <option key={a} value={a}>
                    {artText[a]}
                  </option>
                ))}
              </Auswahl>
            </Feldgruppe>
            <Feldgruppe label={t("Aktion", "Action")} hinweis={t("Meist „use“", "Usually “use”")}>
              <Feld
                list="odrl-aktionen"
                value={r.aktion}
                onChange={(e) => {
                  setzeRegel(i, { aktion: e.target.value });
                }}
              />
            </Feldgruppe>
            <Knopf
              art="still"
              className="h-11"
              onClick={() => {
                aufWert({ ...wert, regeln: wert.regeln.filter((_, j) => j !== i) });
              }}
            >
              {t("Regel entfernen", "Remove rule")}
            </Knopf>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">
                {t("Bedingungen", "Constraints")}
              </span>
              {r.bedingungen.length > 1 && (
                <Auswahl
                  aria-label={t("Verknüpfung", "Logic")}
                  className="h-9 w-auto text-[13px]"
                  value={r.verknuepfung}
                  onChange={(e) => {
                    setzeRegel(i, { verknuepfung: e.target.value as "and" | "or" });
                  }}
                >
                  <option value="and">{t("alle müssen gelten (und)", "all must hold (and)")}</option>
                  <option value="or">{t("eine genügt (oder)", "any is enough (or)")}</option>
                </Auswahl>
              )}
            </div>
            {r.bedingungen.map((b, k) => (
              <div key={k} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.3fr)_9rem_minmax(0,1fr)_auto]">
                <Feld
                  aria-label="leftOperand"
                  placeholder="leftOperand, z. B. fx-policy:Membership"
                  className="font-mono text-[13px]"
                  value={b.links}
                  onChange={(e) => {
                    setzeRegel(i, {
                      bedingungen: r.bedingungen.map((x, j) => (j === k ? { ...x, links: e.target.value } : x)),
                    });
                  }}
                />
                <Auswahl
                  aria-label="operator"
                  value={b.operator}
                  onChange={(e) => {
                    setzeRegel(i, {
                      bedingungen: r.bedingungen.map((x, j) => (j === k ? { ...x, operator: e.target.value } : x)),
                    });
                  }}
                >
                  {OPERATOREN.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Auswahl>
                <Feld
                  aria-label="rightOperand"
                  placeholder={t("Wert oder JSON-Liste", "Value or JSON list")}
                  className="font-mono text-[13px]"
                  value={b.rechts}
                  onChange={(e) => {
                    setzeRegel(i, {
                      bedingungen: r.bedingungen.map((x, j) => (j === k ? { ...x, rechts: e.target.value } : x)),
                    });
                  }}
                />
                <Knopf
                  art="still"
                  className="h-11 w-11 px-0"
                  aria-label={t("Bedingung entfernen", "Remove constraint")}
                  onClick={() => {
                    setzeRegel(i, { bedingungen: r.bedingungen.filter((_, j) => j !== k) });
                  }}
                >
                  ×
                </Knopf>
              </div>
            ))}
            <div>
              <Knopf
                art="rand"
                className="h-9 px-3.5 text-[13px]"
                onClick={() => {
                  setzeRegel(i, { bedingungen: [...r.bedingungen, { links: "", operator: "eq", rechts: "" }] });
                }}
              >
                + {t("Bedingung", "Constraint")}
              </Knopf>
            </div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {(["permission", "prohibition", "obligation"] as const).map((a) => (
          <Knopf
            key={a}
            art="rand"
            className="h-9 px-3.5 text-[13px]"
            onClick={() => {
              aufWert({ ...wert, regeln: [...wert.regeln, { art: a, aktion: "use", verknuepfung: "and", bedingungen: [] }] });
            }}
          >
            + {artText[a]}
          </Knopf>
        ))}
      </div>
      <datalist id="odrl-aktionen">
        {["use", "transfer", "read", "modify", "distribute", "notify"].map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
    </div>
  );
}
