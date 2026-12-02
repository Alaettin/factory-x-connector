import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Feld, Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, Zustand, knopfKlassen } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Mono, Pfeillink, Werte } from "../bausteine/anzeige.js";
import { Rueckfrage } from "../bausteine/dialog.js";
import { Auswahl, Feldgruppe, Textbereich } from "../bausteine/formular.js";
import { JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Segmente, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { PolicyEditor, PolicyLesbar } from "../bausteine/policy.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { useConnector } from "../lib/connector.js";
import { alsListe, entferne, id, kurz, lies, liesText, liste, mgmt, post, put, text, type JsonObjekt } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { datum } from "../lib/format.js";
import { useMelde } from "../lib/meldungen.js";
import { POLICY_KONTEXT, PRAEFIXE, liesPolicy, regelSaetze, schreibePolicy, unbekanntePraefixe, type PolicyModell } from "../lib/policy.js";

function policyTyp(pd: unknown): string {
  return kurz(text(lies(lies(pd, "policy"), "@type")) ?? String(((lies(pd, "policy") ?? {}) as JsonObjekt)["@type"] ?? ""));
}

export function Policies() {
  const t = useT();
  const daten = useEdc(async (c) => {
    const [policies, cds] = await Promise.all([liste(c, "policydefinitions"), liste(c, "contractdefinitions")]);
    return { policies, cds };
  });
  const passt = useCallback(
    (p: JsonObjekt, s: string) =>
      id(p).toLowerCase().includes(s) ||
      regelSaetze(lies(p, "policy"), (de) => de)
        .map((x) => x.satz)
        .join(" ")
        .toLowerCase()
        .includes(s),
    [],
  );
  const l = useListe(daten.daten?.policies ?? [], passt);

  return (
    <>
      <Seitenkopf
        titel="Policies"
        beschreibung={t(
          "Regeln, unter denen Daten genutzt werden dürfen. Contract Definitions verweisen auf sie als Zugangs- und Vertrags-Policy.",
          "Rules under which data may be used. Contract definitions reference them as access and contract policy.",
        )}
      >
        <Link to="/policies/neu" className={knopfKlassen("primaer")}>
          + {t("Policy anlegen", "Create policy")}
        </Link>
      </Seitenkopf>
      <Werkzeugleiste zaehler={t(`${String(l.gefiltert.length)} von ${String(l.gesamt)}`, `${String(l.gefiltert.length)} of ${String(l.gesamt)}`)}>
        <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("ID oder Regel …", "ID or rule …")} />
      </Werkzeugleiste>
      <Zustand
        laedt={daten.laedt && daten.daten === null}
        fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}
        leer={l.gefiltert.length === 0}
        leerText={l.gesamt === 0 ? t("Noch keine Policies. Lege die erste an.", "No policies yet. Create the first one.") : t("Keine Treffer.", "No matches.")}
      >
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[820px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>ID</Kopfzelle>
                <Kopfzelle>{t("Typ", "Type")}</Kopfzelle>
                <Kopfzelle>{t("Regeln", "Rules")}</Kopfzelle>
                <Kopfzelle>{t("Verwendet", "Used")}</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {l.sichtbar.map((p) => {
                const pid = id(p);
                const nutzung = (daten.daten?.cds ?? []).filter((cd) => liesText(cd, "accessPolicyId") === pid || liesText(cd, "contractPolicyId") === pid).length;
                return (
                  <Reihe key={pid}>
                    <Zelle>
                      <Link to={`/policies/${encodeURIComponent(pid)}`} className="font-mono text-[13px] font-semibold hover:underline">
                        {pid}
                      </Link>
                    </Zelle>
                    <Zelle titel={t("Typ", "Type")}>
                      <Etikett>{policyTyp(p)}</Etikett>
                    </Zelle>
                    <Zelle titel={t("Regeln", "Rules")}>
                      <PolicyLesbar policy={lies(p, "policy")} kompakt />
                    </Zelle>
                    <Zelle titel={t("Verwendet", "Used")}>
                      <span className={nutzung === 0 ? "text-[13px] text-text-hinweis" : "text-[13px]"}>
                        {nutzung === 0 ? t("nirgends", "nowhere") : t(`${String(nutzung)}× in Contract Definitions`, `${String(nutzung)}× in contract definitions`)}
                      </span>
                    </Zelle>
                    <Zelle className="text-right">
                      <Pfeillink zu={`/policies/${encodeURIComponent(pid)}`}>{t("Ansehen", "View")}</Pfeillink>
                    </Zelle>
                  </Reihe>
                );
              })}
            </tbody>
          </table>
        </Tabellenflaeche>
      </Zustand>
      <Fusszeile liste={l} />
    </>
  );
}

export function PolicyDetail() {
  const t = useT();
  const { id: pid = "" } = useParams();
  const navigate = useNavigate();
  const melde = useMelde();
  const { aktiv } = useConnector();
  const [loeschen, setzeLoeschen] = useState(false);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);

  const daten = useEdc(
    async (c) => {
      const [pd, cds] = await Promise.all([mgmt<JsonObjekt>(c, `policydefinitions/${encodeURIComponent(pid)}`), liste(c, "contractdefinitions")]);
      return { pd, cds: cds.filter((cd) => liesText(cd, "accessPolicyId") === pid || liesText(cd, "contractPolicyId") === pid) };
    },
    [pid],
  );
  const pd = daten.daten?.pd;

  return (
    <>
      <div className="text-[13px]">
        <Link to="/policies" className="text-primaer-dunkel hover:underline">
          ← Policies
        </Link>
      </div>
      <Zustand laedt={daten.laedt && daten.daten === null} fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}>
        {pd !== undefined && (
          <>
            <Seitenkopf titel={pid}>
              <JsonKnopf wert={pd} titel={`Policy ${pid}`} dateiname={`policy-${pid}.json`} />
              <Link to={`/policies/${encodeURIComponent(pid)}/bearbeiten`} className={knopfKlassen("rand", "h-9 px-3.5 text-[13px]")}>
                {t("Bearbeiten", "Edit")}
              </Link>
              <Knopf
                art="gefahr"
                className="h-9 px-3.5 text-[13px]"
                onClick={() => {
                  setzeLoeschen(true);
                }}
              >
                {t("Löschen", "Delete")}
              </Knopf>
            </Seitenkopf>
            <div className="grid gap-6 lg:grid-cols-2">
              <Abschnitt titel={t("Regeln", "Rules")}>
                <PolicyLesbar policy={lies(pd, "policy")} />
              </Abschnitt>
              <Abschnitt titel={t("Allgemein", "General")}>
                <Werte
                  eintraege={[
                    ["ID", <Mono key="i">{pid}</Mono>],
                    [t("Typ", "Type"), policyTyp(pd)],
                    [t("Angelegt", "Created"), datum(pd["createdAt"] as number | undefined)],
                    [t("Erlaubnisse", "Permissions"), String(alsListe(lies(lies(pd, "policy"), "permission")).length)],
                    [t("Verbote", "Prohibitions"), String(alsListe(lies(lies(pd, "policy"), "prohibition")).length)],
                    [t("Pflichten", "Obligations"), String(alsListe(lies(lies(pd, "policy"), "obligation")).length)],
                  ]}
                />
              </Abschnitt>
              <Abschnitt titel={t("Verwendet in", "Used in")} className="lg:col-span-2">
                {(daten.daten?.cds ?? []).length === 0 ? (
                  <span className="text-[13px] text-text-hinweis">{t("Keiner Contract Definition zugeordnet.", "Not used by any contract definition.")}</span>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {(daten.daten?.cds ?? []).map((cd) => (
                      <li key={id(cd)} className="flex flex-wrap items-center gap-2 text-[14px]">
                        <Link to={`/contract-definitions/${encodeURIComponent(id(cd))}`} className="font-semibold hover:underline">
                          {id(cd)}
                        </Link>
                        {liesText(cd, "accessPolicyId") === pid && <Etikett>Access</Etikett>}
                        {liesText(cd, "contractPolicyId") === pid && <Etikett>Contract</Etikett>}
                      </li>
                    ))}
                  </ul>
                )}
              </Abschnitt>
            </div>
          </>
        )}
      </Zustand>
      <Rueckfrage
        offen={loeschen}
        aufOffen={setzeLoeschen}
        titel={t("Policy löschen?", "Delete policy?")}
        bestaetigenText={t("Löschen", "Delete")}
        art="gefahr"
        laeuft={laeuft}
        fehler={fehler}
        aufBestaetigen={() => {
          if (aktiv === null) return;
          setzeLaeuft(true);
          setzeFehler(null);
          entferne(aktiv.id, `policydefinitions/${encodeURIComponent(pid)}`)
            .then(() => {
              melde("erfolg", t(`Policy „${pid}“ gelöscht.`, `Policy “${pid}” deleted.`));
              void navigate("/policies");
            })
            .catch((e: unknown) => {
              setzeFehler(fehlerText(e as Error));
            })
            .finally(() => {
              setzeLaeuft(false);
            });
        }}
      >
        <p>
          {(daten.daten?.cds ?? []).length > 0
            ? t(
                `Achtung: ${String(daten.daten?.cds.length)} Contract Definition(s) verweisen auf diese Policy. Der Connector lehnt das Löschen dann meist ab.`,
                `Note: ${String(daten.daten?.cds.length)} contract definition(s) reference this policy. The connector usually refuses the deletion.`,
              )
            : t("Die Policy wird aus dem Connector entfernt.", "The policy will be removed from the connector.")}
        </p>
      </Rueckfrage>
    </>
  );
}

export function PolicyFormular() {
  const t = useT();
  const { id: bearbeitenId } = useParams();
  const navigate = useNavigate();
  const melde = useMelde();
  const bearbeiten = bearbeitenId !== undefined;
  const vorlage = useEdc(
    async (c) => (bearbeiten ? mgmt<JsonObjekt>(c, `policydefinitions/${encodeURIComponent(bearbeitenId)}`) : null),
    [bearbeitenId],
  );
  if (vorlage.laedt) return <Zustand laedt fehler={null}>{null}</Zustand>;
  if (vorlage.fehler !== null) return <Zustand laedt={false} fehler={{ message: fehlerText(vorlage.fehler) }}>{null}</Zustand>;
  return (
    <PolicyFormularInhalt
      key={bearbeitenId ?? "neu"}
      pd={vorlage.daten}
      aufGespeichert={(pid) => {
        melde("erfolg", bearbeiten ? t(`Policy „${pid}“ aktualisiert.`, `Policy “${pid}” updated.`) : t(`Policy „${pid}“ angelegt.`, `Policy “${pid}” created.`));
        void navigate(`/policies/${encodeURIComponent(pid)}`);
      }}
    />
  );
}

type Roh = { permission: string; prohibition: string; obligation: string };

function rohAus(policy: JsonObjekt): Roh {
  const feld = (k: string) => JSON.stringify(alsListe(lies(policy, k)), null, 2);
  return { permission: feld("permission"), prohibition: feld("prohibition"), obligation: feld("obligation") };
}

function PolicyFormularInhalt({ pd, aufGespeichert }: { pd: JsonObjekt | null; aufGespeichert: (id: string) => void }) {
  const t = useT();
  const { aktiv } = useConnector();
  const bearbeiten = pd !== null;
  const policyRoh = (pd !== null ? (lies(pd, "policy") as JsonObjekt) : { "@type": "Set", permission: [{ action: "use" }] }) ?? {};
  const anfangsModell = liesPolicy(policyRoh);
  const [pid, setzePid] = useState(pd !== null ? id(pd) : "");
  const [modus, setzeModus] = useState<"struktur" | "json">(anfangsModell === null ? "json" : "struktur");
  const [modell, setzeModell] = useState<PolicyModell>(anfangsModell ?? { typ: "Set", regeln: [] });
  const [roh, setzeRoh] = useState<Roh>(() => (anfangsModell !== null ? rohAus(schreibePolicy(anfangsModell)) : rohAus(policyRoh)));
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);
  const komplex = anfangsModell === null;

  function policyAusRoh(): JsonObjekt {
    const p: JsonObjekt = { "@type": modell.typ };
    for (const k of ["permission", "prohibition", "obligation"] as const) {
      const s = roh[k].trim();
      if (s === "") {
        p[k] = [];
        continue;
      }
      try {
        p[k] = JSON.parse(s) as unknown;
      } catch {
        throw new Error(t(`Ungültiges JSON in ${k}`, `Invalid JSON for ${k}`));
      }
    }
    return p;
  }

  function wechsle(neu: "struktur" | "json") {
    setzeFehler(null);
    if (neu === "json") {
      setzeRoh(rohAus(schreibePolicy(modell)));
    } else {
      let p: JsonObjekt;
      try {
        p = policyAusRoh();
      } catch (e) {
        setzeFehler((e as Error).message);
        return;
      }
      const m = liesPolicy(p);
      if (m === null) {
        setzeFehler(t("Diese Policy enthält Strukturen, die der Editor nicht abbildet. Bitte im JSON-Modus bleiben.", "This policy contains structures the editor cannot show. Please stay in JSON mode."));
        return;
      }
      setzeModell({ ...m, typ: modell.typ });
    }
    setzeModus(neu);
  }

  async function speichern() {
    if (aktiv === null) return;
    let policy: JsonObjekt;
    try {
      policy = modus === "struktur" ? schreibePolicy(modell) : policyAusRoh();
    } catch (e) {
      setzeFehler((e as Error).message);
      return;
    }
    const fremd = unbekanntePraefixe(policy);
    if (fremd.length > 0) {
      setzeFehler(
        t(
          `Unbekanntes Präfix: ${fremd.join(", ")}. Bekannt sind ${Object.keys(PRAEFIXE).join(", ")}; sonst bitte die volle IRI (https://…) eintragen.`,
          `Unknown prefix: ${fremd.join(", ")}. Known are ${Object.keys(PRAEFIXE).join(", ")}; otherwise please enter the full IRI (https://…).`,
        ),
      );
      return;
    }
    const zielId = pid.trim() !== "" ? pid.trim() : crypto.randomUUID();
    const koerper = { "@context": POLICY_KONTEXT, "@type": "PolicyDefinition", "@id": zielId, policy };
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      if (bearbeiten) await put(aktiv.id, `policydefinitions/${encodeURIComponent(zielId)}`, koerper);
      else await post(aktiv.id, "policydefinitions", koerper);
      aufGespeichert(zielId);
    } catch (e) {
      setzeFehler(fehlerText(e as Error));
    } finally {
      setzeLaeuft(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void speichern();
      }}
    >
      <div className="text-[13px]">
        <Link to={bearbeiten ? `/policies/${encodeURIComponent(pid)}` : "/policies"} className="text-primaer-dunkel hover:underline">
          ← {t("Zurück", "Back")}
        </Link>
      </div>
      <Seitenkopf titel={bearbeiten ? t("Policy bearbeiten", "Edit policy") : t("Policy anlegen", "Create policy")} />
      <Abschnitt titel={t("Allgemein", "General")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Feldgruppe label="ID" hinweis={bearbeiten ? t("Die ID lässt sich nicht ändern.", "The ID cannot be changed.") : t("Leer lassen für eine zufällige UUID.", "Leave empty for a random UUID.")}>
            <Feld
              name="id"
              value={pid}
              readOnly={bearbeiten}
              className="font-mono read-only:bg-flaeche-zwei"
              onChange={(e) => {
                setzePid(e.target.value);
              }}
            />
          </Feldgruppe>
          <Feldgruppe label={t("Policy-Typ", "Policy type")} pflicht>
            <Auswahl
              name="typ"
              value={modell.typ}
              onChange={(e) => {
                setzeModell({ ...modell, typ: e.target.value as PolicyModell["typ"] });
              }}
            >
              {["Set", "Offer", "Contract"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Auswahl>
          </Feldgruppe>
        </div>
      </Abschnitt>
      <Abschnitt
        titel={t("Regeln", "Rules")}
        rechts={
          <Segmente
            label={t("Eingabe", "Input")}
            wert={modus}
            aufWert={wechsle}
            optionen={[
              { wert: "struktur", text: t("Strukturiert", "Structured") },
              { wert: "json", text: "JSON" },
            ]}
          />
        }
      >
        {komplex && modus === "json" && (
          <Hinweis ton="info">
            {t("Diese Policy nutzt Strukturen, die nur im JSON-Modus vollständig bearbeitet werden können.", "This policy uses structures that can only be edited fully in JSON mode.")}
          </Hinweis>
        )}
        {modus === "struktur" ? (
          <>
            <PolicyEditor wert={modell} aufWert={setzeModell} />
            <div className="border-t border-linie pt-4">
              <span className="text-[12px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">{t("Vorschau", "Preview")}</span>
              <div className="mt-2">
                <PolicyLesbar policy={schreibePolicy(modell)} />
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-4">
            {(["permission", "prohibition", "obligation"] as const).map((k) => (
              <Feldgruppe key={k} label={{ permission: "Permissions", prohibition: "Prohibitions", obligation: "Obligations" }[k]} hinweis={t("Erwartet JSON (Liste von Regeln)", "Expects JSON (list of rules)")}>
                <Textbereich
                  name={k}
                  value={roh[k]}
                  spellCheck={false}
                  onChange={(e) => {
                    setzeRoh({ ...roh, [k]: e.target.value });
                  }}
                />
              </Feldgruppe>
            ))}
          </div>
        )}
      </Abschnitt>
      {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
      <div className="flex flex-wrap justify-end gap-3">
        <Link to={bearbeiten ? `/policies/${encodeURIComponent(pid)}` : "/policies"} className={knopfKlassen("rand")}>
          {t("Abbrechen", "Cancel")}
        </Link>
        <Knopf type="submit" disabled={laeuft}>
          {laeuft ? t("Speichert …", "Saving …") : bearbeiten ? t("Policy speichern", "Update policy") : t("Policy anlegen", "Create policy")}
        </Knopf>
      </div>
    </form>
  );
}
