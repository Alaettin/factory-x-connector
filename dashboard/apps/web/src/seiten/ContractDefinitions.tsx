import { useCallback, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Feld, Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, Zustand, cn, knopfKlassen } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Mono, Pfeillink, Werte } from "../bausteine/anzeige.js";
import { Rueckfrage } from "../bausteine/dialog.js";
import { Auswahl, Feldgruppe, Textbereich } from "../bausteine/formular.js";
import { JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Segmente, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { PolicyLesbar } from "../bausteine/policy.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { bietetAn, kriterien, kriteriumText } from "../lib/auswahl.js";
import { useConnector } from "../lib/connector.js";
import { EDC, KONTEXT, entferne, id, lies, liesText, liste, mgmt, post, put, type JsonObjekt } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { datum } from "../lib/format.js";
import { useMelde } from "../lib/meldungen.js";

function assetName(assets: JsonObjekt[], aid: string): string {
  const a = assets.find((x) => id(x) === aid);
  return liesText(a?.["properties"], "name") ?? aid;
}

/** Die Assets, die eine Definition trifft, oder `null`, wenn die Auswahl nicht pruefbar ist. */
function getroffen(cd: unknown, assets: JsonObjekt[]): JsonObjekt[] | null {
  const r = assets.map((a) => bietetAn(cd, id(a)));
  if (r.some((x) => x === null)) return null;
  return assets.filter((_, i) => r[i] === true);
}

export function ContractDefinitions() {
  const t = useT();
  const daten = useEdc(async (c) => {
    const [cds, assets] = await Promise.all([liste(c, "contractdefinitions"), liste(c, "assets")]);
    return { cds, assets };
  });
  const passt = useCallback(
    (cd: JsonObjekt, s: string) =>
      [id(cd), liesText(cd, "accessPolicyId"), liesText(cd, "contractPolicyId"), ...kriterien(cd).map(kriteriumText)]
        .filter((x): x is string => typeof x === "string")
        .some((x) => x.toLowerCase().includes(s)),
    [],
  );
  const l = useListe(daten.daten?.cds ?? [], passt);
  const assets = daten.daten?.assets ?? [];

  return (
    <>
      <Seitenkopf
        titel="Contract Definitions"
        beschreibung={t(
          "Machen Assets im Katalog sichtbar: welche Assets, für wen (Zugangs-Policy) und zu welchen Bedingungen (Vertrags-Policy).",
          "Make assets visible in the catalog: which assets, for whom (access policy) and on which terms (contract policy).",
        )}
      >
        <Link to="/contract-definitions/neu" className={knopfKlassen("primaer")}>
          + {t("Definition anlegen", "Create definition")}
        </Link>
      </Seitenkopf>
      <Werkzeugleiste zaehler={t(`${String(l.gefiltert.length)} von ${String(l.gesamt)}`, `${String(l.gefiltert.length)} of ${String(l.gesamt)}`)}>
        <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("ID, Policy, Asset …", "ID, policy, asset …")} />
      </Werkzeugleiste>
      <Zustand
        laedt={daten.laedt && daten.daten === null}
        fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}
        leer={l.gefiltert.length === 0}
        leerText={l.gesamt === 0 ? t("Noch keine Contract Definitions.", "No contract definitions yet.") : t("Keine Treffer.", "No matches.")}
      >
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[860px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>ID</Kopfzelle>
                <Kopfzelle>{t("Zugang", "Access")}</Kopfzelle>
                <Kopfzelle>{t("Vertrag", "Contract")}</Kopfzelle>
                <Kopfzelle>Assets</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {l.sichtbar.map((cd) => {
                const cid = id(cd);
                const treffer = getroffen(cd, assets);
                const alle = kriterien(cd).length === 0;
                return (
                  <Reihe key={cid}>
                    <Zelle>
                      <Link to={`/contract-definitions/${encodeURIComponent(cid)}`} className="font-mono text-[13px] font-semibold hover:underline">
                        {cid}
                      </Link>
                    </Zelle>
                    <Zelle titel={t("Zugang", "Access")}>
                      <Link to={`/policies/${encodeURIComponent(liesText(cd, "accessPolicyId") ?? "")}`} className="font-mono text-[12px] hover:underline">
                        {liesText(cd, "accessPolicyId")}
                      </Link>
                    </Zelle>
                    <Zelle titel={t("Vertrag", "Contract")}>
                      <Link to={`/policies/${encodeURIComponent(liesText(cd, "contractPolicyId") ?? "")}`} className="font-mono text-[12px] hover:underline">
                        {liesText(cd, "contractPolicyId")}
                      </Link>
                    </Zelle>
                    <Zelle titel="Assets">
                      {alle ? (
                        <span className="text-[13px] font-semibold text-warnung">{t(`Alle Assets (${String(assets.length)})`, `All assets (${String(assets.length)})`)}</span>
                      ) : treffer === null ? (
                        <span className="text-[13px]">{kriterien(cd).map(kriteriumText).join(" · ")}</span>
                      ) : (
                        <span className="text-[13px]">
                          {treffer.length <= 2
                            ? treffer.map((a) => liesText(a["properties"], "name") ?? id(a)).join(", ") || t("keins", "none")
                            : t(`${String(treffer.length)} Assets`, `${String(treffer.length)} assets`)}
                        </span>
                      )}
                    </Zelle>
                    <Zelle className="text-right">
                      <Pfeillink zu={`/contract-definitions/${encodeURIComponent(cid)}`}>{t("Ansehen", "View")}</Pfeillink>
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

export function ContractDefinitionDetail() {
  const t = useT();
  const { id: cid = "" } = useParams();
  const navigate = useNavigate();
  const melde = useMelde();
  const { aktiv } = useConnector();
  const [loeschen, setzeLoeschen] = useState(false);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);

  const daten = useEdc(
    async (c) => {
      const cd = await mgmt<JsonObjekt>(c, `contractdefinitions/${encodeURIComponent(cid)}`);
      const [assets, zugang, vertrag] = await Promise.all([
        liste(c, "assets"),
        mgmt<JsonObjekt>(c, `policydefinitions/${encodeURIComponent(liesText(cd, "accessPolicyId") ?? "")}`).catch(() => null),
        mgmt<JsonObjekt>(c, `policydefinitions/${encodeURIComponent(liesText(cd, "contractPolicyId") ?? "")}`).catch(() => null),
      ]);
      return { cd, assets, zugang, vertrag };
    },
    [cid],
  );
  const cd = daten.daten?.cd;
  const treffer = cd !== undefined ? getroffen(cd, daten.daten?.assets ?? []) : null;

  return (
    <>
      <div className="text-[13px]">
        <Link to="/contract-definitions" className="text-primaer-dunkel hover:underline">
          ← Contract Definitions
        </Link>
      </div>
      <Zustand laedt={daten.laedt && daten.daten === null} fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}>
        {cd !== undefined && (
          <>
            <Seitenkopf titel={cid}>
              <JsonKnopf wert={cd} titel={`Contract Definition ${cid}`} dateiname={`contract-definition-${cid}.json`} />
              <Link to={`/contract-definitions/${encodeURIComponent(cid)}/bearbeiten`} className={knopfKlassen("rand", "h-9 px-3.5 text-[13px]")}>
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
            {kriterien(cd).length === 0 && (
              <Hinweis ton="warnung">
                {t("Ohne Asset-Auswahl bietet diese Definition alle Assets an, auch künftige.", "Without an asset selector, this definition offers all assets, including future ones.")}
              </Hinweis>
            )}
            <div className="grid gap-6 lg:grid-cols-2">
              <Abschnitt titel={t("Zugangs-Policy", "Access policy")} rechts={<Pfeillink zu={`/policies/${encodeURIComponent(liesText(cd, "accessPolicyId") ?? "")}`}>{liesText(cd, "accessPolicyId") ?? ""}</Pfeillink>}>
                <p className="text-[13px] text-text-hinweis">{t("Wer das Angebot im Katalog sieht.", "Who sees the offer in the catalog.")}</p>
                {daten.daten?.zugang != null ? <PolicyLesbar policy={lies(daten.daten.zugang, "policy")} /> : <Hinweis ton="fehler">{t("Policy nicht gefunden", "Policy not found")}</Hinweis>}
              </Abschnitt>
              <Abschnitt titel={t("Vertrags-Policy", "Contract policy")} rechts={<Pfeillink zu={`/policies/${encodeURIComponent(liesText(cd, "contractPolicyId") ?? "")}`}>{liesText(cd, "contractPolicyId") ?? ""}</Pfeillink>}>
                <p className="text-[13px] text-text-hinweis">{t("Was im Vertrag steht.", "What the contract states.")}</p>
                {daten.daten?.vertrag != null ? <PolicyLesbar policy={lies(daten.daten.vertrag, "policy")} /> : <Hinweis ton="fehler">{t("Policy nicht gefunden", "Policy not found")}</Hinweis>}
              </Abschnitt>
              <Abschnitt titel={t("Asset-Auswahl", "Asset selector")}>
                <Werte
                  eintraege={[
                    [t("Kriterien", "Criteria"), kriterien(cd).length === 0 ? t("keine (alle Assets)", "none (all assets)") : kriterien(cd).map(kriteriumText).join(" UND ")],
                    [t("Angelegt", "Created"), datum(cd["createdAt"] as number | undefined)],
                  ]}
                />
              </Abschnitt>
              <Abschnitt titel={t("Angebotene Assets", "Offered assets")}>
                {treffer === null ? (
                  <span className="text-[13px] text-text-hinweis">{t("Die Kriterien lassen sich hier nicht auswerten.", "The criteria cannot be evaluated here.")}</span>
                ) : treffer.length === 0 ? (
                  <Hinweis ton="warnung">{t("Die Auswahl trifft kein vorhandenes Asset.", "The selector matches no existing asset.")}</Hinweis>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {treffer.map((a) => (
                      <li key={id(a)} className="flex flex-wrap items-baseline gap-2 text-[14px]">
                        <Link to={`/assets/${encodeURIComponent(id(a))}`} className="font-semibold hover:underline">
                          {liesText(a["properties"], "name") ?? id(a)}
                        </Link>
                        <Mono className="text-text-hinweis">{id(a)}</Mono>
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
        titel={t("Contract Definition löschen?", "Delete contract definition?")}
        bestaetigenText={t("Löschen", "Delete")}
        art="gefahr"
        laeuft={laeuft}
        fehler={fehler}
        aufBestaetigen={() => {
          if (aktiv === null) return;
          setzeLaeuft(true);
          setzeFehler(null);
          entferne(aktiv.id, `contractdefinitions/${encodeURIComponent(cid)}`)
            .then(() => {
              melde("erfolg", t(`„${cid}“ gelöscht.`, `“${cid}” deleted.`));
              void navigate("/contract-definitions");
            })
            .catch((e: unknown) => {
              setzeFehler(fehlerText(e as Error));
            })
            .finally(() => {
              setzeLaeuft(false);
            });
        }}
      >
        <p>{t("Die angebotenen Assets verschwinden aus dem Katalog. Bestehende Verträge bleiben gültig.", "The offered assets disappear from the catalog. Existing contracts remain valid.")}</p>
      </Rueckfrage>
    </>
  );
}

export function ContractDefinitionFormular() {
  const t = useT();
  const { id: bearbeitenId } = useParams();
  const navigate = useNavigate();
  const melde = useMelde();
  const bearbeiten = bearbeitenId !== undefined;
  const vorlage = useEdc(
    async (c) => {
      const [cd, policies, assets] = await Promise.all([
        bearbeiten ? mgmt<JsonObjekt>(c, `contractdefinitions/${encodeURIComponent(bearbeitenId)}`) : Promise.resolve(null),
        liste(c, "policydefinitions"),
        liste(c, "assets"),
      ]);
      return { cd, policies, assets };
    },
    [bearbeitenId],
  );
  if (vorlage.laedt || vorlage.daten === null) {
    return <Zustand laedt={vorlage.laedt} fehler={vorlage.fehler === null ? null : { message: fehlerText(vorlage.fehler) }}>{null}</Zustand>;
  }
  return (
    <CdFormularInhalt
      key={bearbeitenId ?? "neu"}
      {...vorlage.daten}
      aufGespeichert={(cid) => {
        melde("erfolg", bearbeiten ? t(`„${cid}“ aktualisiert.`, `“${cid}” updated.`) : t(`„${cid}“ angelegt.`, `“${cid}” created.`));
        void navigate(`/contract-definitions/${encodeURIComponent(cid)}`);
      }}
    />
  );
}

type AuswahlArt = "assets" | "alle" | "json";

function CdFormularInhalt({
  cd,
  policies,
  assets,
  aufGespeichert,
}: {
  cd: JsonObjekt | null;
  policies: JsonObjekt[];
  assets: JsonObjekt[];
  aufGespeichert: (id: string) => void;
}) {
  const t = useT();
  const { aktiv } = useConnector();
  const bearbeiten = cd !== null;
  const ks = cd !== null ? kriterien(cd) : [];
  const nurIds = ks.length > 0 && assets.every((a) => bietetAn(cd, id(a)) !== null);
  const startArt: AuswahlArt = cd === null ? "assets" : ks.length === 0 ? "alle" : nurIds ? "assets" : "json";

  const [cid, setzeCid] = useState(cd !== null ? id(cd) : "");
  const [zugang, setzeZugang] = useState(cd !== null ? (liesText(cd, "accessPolicyId") ?? "") : (id(policies[0]) || ""));
  const [vertrag, setzeVertrag] = useState(cd !== null ? (liesText(cd, "contractPolicyId") ?? "") : (id(policies[0]) || ""));
  const [art, setzeArt] = useState<AuswahlArt>(startArt);
  const [gewaehlt, setzeGewaehlt] = useState<string[]>(cd !== null && nurIds ? assets.filter((a) => bietetAn(cd, id(a)) === true).map(id) : []);
  const [jsonText, setzeJsonText] = useState(JSON.stringify(cd !== null ? (lies(cd, "assetsSelector") ?? []) : [], null, 2));
  const [suche, setzeSuche] = useState("");
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);

  const gefiltert = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return s === "" ? assets : assets.filter((a) => `${id(a)} ${liesText(a["properties"], "name") ?? ""}`.toLowerCase().includes(s));
  }, [assets, suche]);

  async function speichern() {
    if (aktiv === null) return;
    if (zugang === "" || vertrag === "") {
      setzeFehler(t("Bitte Zugangs- und Vertrags-Policy wählen.", "Please choose access and contract policy."));
      return;
    }
    let selektor: unknown[] = [];
    if (art === "assets") {
      if (gewaehlt.length === 0) {
        setzeFehler(t("Bitte mindestens ein Asset wählen oder „Alle Assets“.", "Please choose at least one asset or “All assets”."));
        return;
      }
      selektor = [
        {
          "@type": "Criterion",
          operandLeft: `${EDC}id`,
          operator: gewaehlt.length === 1 ? "=" : "in",
          operandRight: gewaehlt.length === 1 ? gewaehlt[0] : gewaehlt,
        },
      ];
    } else if (art === "json") {
      try {
        const p = JSON.parse(jsonText) as unknown;
        selektor = Array.isArray(p) ? p : [p];
      } catch {
        setzeFehler(t("Ungültiges JSON in der Asset-Auswahl.", "Invalid JSON in the asset selector."));
        return;
      }
    }
    const zielId = cid.trim() !== "" ? cid.trim() : crypto.randomUUID();
    const koerper = { "@context": KONTEXT, "@type": "ContractDefinition", "@id": zielId, accessPolicyId: zugang, contractPolicyId: vertrag, assetsSelector: selektor };
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      if (bearbeiten) await put(aktiv.id, "contractdefinitions", koerper);
      else await post(aktiv.id, "contractdefinitions", koerper);
      aufGespeichert(zielId);
    } catch (e) {
      setzeFehler(fehlerText(e as Error));
    } finally {
      setzeLaeuft(false);
    }
  }

  const policyWahl = (wert: string, setze: (s: string) => void, name: string) => (
    <Auswahl
      name={name}
      value={wert}
      onChange={(e) => {
        setze(e.target.value);
      }}
    >
      <option value="">{t("Bitte wählen", "Please choose")}</option>
      {policies.map((p) => (
        <option key={id(p)} value={id(p)}>
          {id(p)}
        </option>
      ))}
    </Auswahl>
  );
  const policyVon = (pid: string) => policies.find((p) => id(p) === pid);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void speichern();
      }}
    >
      <div className="text-[13px]">
        <Link to={bearbeiten ? `/contract-definitions/${encodeURIComponent(cid)}` : "/contract-definitions"} className="text-primaer-dunkel hover:underline">
          ← {t("Zurück", "Back")}
        </Link>
      </div>
      <Seitenkopf titel={bearbeiten ? t("Contract Definition bearbeiten", "Edit contract definition") : t("Contract Definition anlegen", "Create contract definition")} />
      {policies.length === 0 && (
        <Hinweis ton="warnung">
          {t("Es gibt noch keine Policy. Eine Contract Definition braucht zwei.", "There is no policy yet. A contract definition needs two.")}{" "}
          <Link to="/policies/neu" className="font-semibold underline">
            {t("Policy anlegen", "Create policy")}
          </Link>
        </Hinweis>
      )}
      <Abschnitt titel={t("Allgemein", "General")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Feldgruppe label="ID" hinweis={bearbeiten ? t("Unveränderlich", "Immutable") : t("Leer = zufällige UUID", "Empty = random UUID")}>
            <Feld
              name="id"
              value={cid}
              readOnly={bearbeiten}
              className="font-mono read-only:bg-flaeche-zwei"
              onChange={(e) => {
                setzeCid(e.target.value);
              }}
            />
          </Feldgruppe>
          <Feldgruppe label={t("Zugangs-Policy", "Access policy")} pflicht hinweis={t("Wer das Angebot sieht", "Who sees the offer")}>
            {policyWahl(zugang, setzeZugang, "accessPolicyId")}
          </Feldgruppe>
          <Feldgruppe label={t("Vertrags-Policy", "Contract policy")} pflicht hinweis={t("Was im Vertrag steht", "What the contract states")}>
            {policyWahl(vertrag, setzeVertrag, "contractPolicyId")}
          </Feldgruppe>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {policyVon(zugang) !== undefined && <PolicyLesbar policy={lies(policyVon(zugang), "policy")} kompakt />}
          {policyVon(vertrag) !== undefined && <PolicyLesbar policy={lies(policyVon(vertrag), "policy")} kompakt />}
        </div>
      </Abschnitt>
      <Abschnitt
        titel={t("Asset-Auswahl", "Asset selector")}
        rechts={
          <Segmente
            label={t("Auswahl", "Selection")}
            wert={art}
            aufWert={setzeArt}
            optionen={[
              { wert: "assets", text: t("Assets wählen", "Pick assets") },
              { wert: "alle", text: t("Alle Assets", "All assets") },
              { wert: "json", text: t("Kriterien (JSON)", "Criteria (JSON)") },
            ]}
          />
        }
      >
        {art === "alle" && (
          <Hinweis ton="warnung">
            {t(
              `Ohne Auswahl werden alle ${String(assets.length)} Assets angeboten, auch künftig angelegte.`,
              `Without a selector all ${String(assets.length)} assets are offered, including future ones.`,
            )}
          </Hinweis>
        )}
        {art === "json" && (
          <Feldgruppe label={t("Kriterien", "Criteria")} hinweis={t("Liste von Criterion-Objekten (operandLeft, operator, operandRight).", "List of Criterion objects (operandLeft, operator, operandRight).")}>
            <Textbereich
              value={jsonText}
              spellCheck={false}
              className="min-h-40"
              onChange={(e) => {
                setzeJsonText(e.target.value);
              }}
            />
          </Feldgruppe>
        )}
        {art === "assets" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Feld
                type="search"
                className="sm:max-w-[320px]"
                placeholder={t("Assets durchsuchen …", "Search assets …")}
                value={suche}
                onChange={(e) => {
                  setzeSuche(e.target.value);
                }}
              />
              <span className="text-[13px] text-text-hinweis">
                {t(`${String(gewaehlt.length)} von ${String(assets.length)} gewählt`, `${String(gewaehlt.length)} of ${String(assets.length)} selected`)}
              </span>
            </div>
            <div className="max-h-[22rem] overflow-y-auto border border-linie">
              {gefiltert.map((a) => {
                const aid = id(a);
                const an = gewaehlt.includes(aid);
                return (
                  <label key={aid} className={cn("flex cursor-pointer items-center gap-3 border-b border-linie px-3 py-2.5 last:border-b-0", an && "bg-primaer-grund")}>
                    <input
                      type="checkbox"
                      checked={an}
                      onChange={() => {
                        setzeGewaehlt(an ? gewaehlt.filter((x) => x !== aid) : [...gewaehlt, aid]);
                      }}
                      className="size-4 accent-[var(--color-primaer)]"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[14px] font-semibold">{assetName(assets, aid)}</span>
                      <Mono className="text-text-hinweis">{aid}</Mono>
                    </span>
                    <span className="ml-auto">
                      <Etikett>{liesText(a["dataAddress"], "type") ?? ""}</Etikett>
                    </span>
                  </label>
                );
              })}
              {gefiltert.length === 0 && <p className="p-4 text-[13px] text-text-hinweis">{t("Keine Assets gefunden.", "No assets found.")}</p>}
            </div>
          </div>
        )}
      </Abschnitt>
      {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
      <div className="flex flex-wrap justify-end gap-3">
        <Link to={bearbeiten ? `/contract-definitions/${encodeURIComponent(cid)}` : "/contract-definitions"} className={knopfKlassen("rand")}>
          {t("Abbrechen", "Cancel")}
        </Link>
        <Knopf type="submit" disabled={laeuft}>
          {laeuft ? t("Speichert …", "Saving …") : bearbeiten ? t("Speichern", "Save") : t("Anlegen", "Create")}
        </Knopf>
      </div>
    </form>
  );
}
