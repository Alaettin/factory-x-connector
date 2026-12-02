import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Feld, Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, cn, knopfKlassen } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Marke, Mono, Werte } from "../bausteine/anzeige.js";
import { Schaufenster } from "../bausteine/dialog.js";
import { Auswahl, Feldgruppe } from "../bausteine/formular.js";
import { JsonAnsicht, JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Segmente, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { PolicyLesbar } from "../bausteine/policy.js";
import { Schrittleiste } from "../bausteine/schritte.js";
import { alsFehler, fehlerText } from "../lib/abruf.js";
import { useConnector, type ConnectorInfo } from "../lib/connector.js";
import { KONTEXT, alsListe, id, lies, liesText, mgmt, partnerKurz, post, type JsonObjekt } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { datum } from "../lib/format.js";
import { useMelde } from "../lib/meldungen.js";

/** Ein Eintrag im Katalog, mit Anbieter und Adresse, unter der verhandelt wird. */
interface Angebot {
  datensatz: JsonObjekt;
  anbieter: string;
  adresse: string;
  /** `@context` der Katalogantwort, fuer die Praefixe in Constraints. */
  kontext: unknown;
}

interface Partner {
  did: string;
  adresse: string;
  zeit: number;
}

const ZULETZT = "fx-katalog-partner";

function leseZuletzt(): Partner[] {
  try {
    const roh = JSON.parse(window.localStorage.getItem(ZULETZT) ?? "[]") as unknown;
    return Array.isArray(roh) ? (roh as Partner[]) : [];
  } catch {
    return [];
  }
}

function merke(p: Partner): Partner[] {
  const neu = [p, ...leseZuletzt().filter((x) => !(x.did === p.did && x.adresse === p.adresse))].slice(0, 8);
  try {
    window.localStorage.setItem(ZULETZT, JSON.stringify(neu));
  } catch {
    // absichtlich still
  }
  return neu;
}

const DID_MUSTER = /^did:web:.+$/;
const URL_MUSTER = /^https?:\/\/.+$/;

function angeboteAus(katalog: JsonObjekt, adresseVorgabe: string): Angebot[] {
  const anbieter = liesText(katalog, "participantId") ?? "";
  const kontext = katalog["@context"];
  const ergebnis: Angebot[] = [];
  for (const d of alsListe<JsonObjekt>(lies(katalog, "dataset"))) {
    const adresse =
      liesText(lies(alsListe(lies(d, "distribution"))[0], "accessService"), "endpointURL") ?? adresseVorgabe;
    ergebnis.push({ datensatz: d, anbieter, adresse, kontext });
  }
  // Verschachtelte Kataloge (Federated Catalog, Unterkataloge) mit eigener Adresse.
  for (const k of alsListe<JsonObjekt>(lies(katalog, "catalog"))) ergebnis.push(...angeboteAus(k, adresseVorgabe));
  return ergebnis;
}

export function formate(d: unknown): string[] {
  return Array.from(new Set(alsListe(lies(d, "distribution")).map((x) => liesText(x, "format") ?? "").filter((f) => f !== "")));
}

export function Katalog() {
  const t = useT();
  const melde = useMelde();
  const { aktiv, liste: connectoren, stand } = useConnector();
  const andere = connectoren.filter((c) => c.id !== aktiv?.id && c.did !== undefined);
  const [quelle, setzeQuelle] = useState<"hand" | "connector" | "foederiert">("hand");
  const [did, setzeDid] = useState("");
  const [adresse, setzeAdresse] = useState("");
  const [connectorWahl, setzeConnectorWahl] = useState("");
  const [zuletzt, setzeZuletzt] = useState<Partner[]>(leseZuletzt);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [ergebnis, setzeErgebnis] = useState<{ angebote: Angebot[]; roh: unknown; partner: string; zeit: number } | null>(null);
  const [verhandeln, setzeVerhandeln] = useState<Angebot | null>(null);

  // Ein Connectorwechsel macht das alte Ergebnis ungueltig.
  useEffect(() => {
    setzeErgebnis(null);
    setzeFehler(null);
  }, [stand]);

  const passt = useCallback(
    (a: Angebot, s: string) =>
      [id(a.datensatz), liesText(a.datensatz, "name"), liesText(a.datensatz, "description"), a.anbieter, ...formate(a.datensatz)]
        .filter((x): x is string => typeof x === "string")
        .some((x) => x.toLowerCase().includes(s)),
    [],
  );
  const l = useListe(ergebnis?.angebote ?? [], passt, 15);

  async function abfragen(zielDid: string, zielAdresse: string) {
    if (aktiv === null) return;
    if (!DID_MUSTER.test(zielDid)) {
      setzeFehler(t("Die DID muss mit did:web: beginnen.", "The DID must start with did:web:."));
      return;
    }
    if (!URL_MUSTER.test(zielAdresse)) {
      setzeFehler(t("Die Adresse muss mit http:// oder https:// beginnen.", "The address must start with http:// or https://."));
      return;
    }
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      const katalog = await post<JsonObjekt>(aktiv.id, "catalog/request", {
        "@context": KONTEXT,
        "@type": "CatalogRequest",
        counterPartyAddress: zielAdresse,
        counterPartyId: zielDid,
        protocol: aktiv.protocolVersion,
        querySpec: { "@type": "QuerySpec", offset: 0, limit: 1000 },
      });
      setzeErgebnis({ angebote: angeboteAus(katalog, zielAdresse), roh: katalog, partner: zielDid, zeit: Date.now() });
      setzeZuletzt(merke({ did: zielDid, adresse: zielAdresse, zeit: Date.now() }));
      l.setzeSeite(1);
    } catch (e) {
      const f = alsFehler(e);
      setzeFehler(
        f.status === 400
          ? `${t("Ungültige Adresse oder DID des Partners.", "Invalid partner address or DID.")} ${fehlerText(f)}`
          : fehlerText(f),
      );
      setzeErgebnis(null);
    } finally {
      setzeLaeuft(false);
    }
  }

  async function foederiert() {
    if (aktiv === null) return;
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      const kataloge = await post<JsonObjekt[]>(aktiv.id, "catalogs/request", { "@context": KONTEXT, "@type": "QuerySpec", offset: 0, limit: 1000 });
      setzeErgebnis({
        angebote: alsListe<JsonObjekt>(kataloge).flatMap((k) => angeboteAus(k, "")),
        roh: kataloge,
        partner: "Federated Catalog",
        zeit: Date.now(),
      });
    } catch (e) {
      setzeFehler(fehlerText(alsFehler(e)));
    } finally {
      setzeLaeuft(false);
    }
  }

  const eigene = aktiv?.did !== undefined && aktiv.protocolUrl !== "";

  return (
    <>
      <Seitenkopf
        titel={t("Katalog", "Catalog")}
        beschreibung={t(
          "Angebote eines Partners abrufen und einen Vertrag verhandeln. Danach steht der Vertrag unter „Verträge“, dort lassen sich die Daten holen.",
          "Request a partner's offers and negotiate a contract. The contract then appears under “Contracts”, where the data can be fetched.",
        )}
      />
      <Abschnitt
        titel={t("Partner abfragen", "Request partner")}
        rechts={
          <Segmente
            label={t("Quelle", "Source")}
            wert={quelle}
            aufWert={setzeQuelle}
            optionen={[
              { wert: "hand", text: t("Von Hand", "Manual") },
              ...(andere.length > 0 ? [{ wert: "connector" as const, text: t("Eingetragener Connector", "Saved connector") }] : []),
              ...(aktiv?.federatedCatalogUrl !== undefined ? [{ wert: "foederiert" as const, text: "Federated Catalog" }] : []),
            ]}
          />
        }
      >
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-hinweis">
          <Etikett>{aktiv?.protocolVersion ?? ""}</Etikett>
          {aktiv?.federatedCatalogUrl !== undefined && <Etikett>Federated Catalog</Etikett>}
        </div>
        {quelle === "hand" && (
          <form
            className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              void abfragen(did.trim(), adresse.trim());
            }}
          >
            <Feldgruppe label={t("DID des Partners", "Counter party DID")} pflicht>
              <Feld
                name="did"
                placeholder="did:web:…"
                className="font-mono text-[13px]"
                value={did}
                onChange={(e) => {
                  setzeDid(e.target.value);
                }}
              />
            </Feldgruppe>
            <Feldgruppe label={t("DSP-Adresse des Partners", "Counter party address")} pflicht>
              <Feld
                name="adresse"
                placeholder="https://…/api/v1/dsp/2025-1"
                className="font-mono text-[13px]"
                value={adresse}
                onChange={(e) => {
                  setzeAdresse(e.target.value);
                }}
              />
            </Feldgruppe>
            <Knopf type="submit" disabled={laeuft}>
              {laeuft ? t("Fragt ab …", "Requesting …") : t("Katalog abrufen", "Request catalog")}
            </Knopf>
          </form>
        )}
        {quelle === "connector" && (
          <form
            className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              const c = andere.find((x) => x.id === connectorWahl);
              if (c?.did !== undefined) void abfragen(c.did, c.protocolUrl);
            }}
          >
            <Feldgruppe label={t("Connector", "Connector")}>
              <Auswahl
                value={connectorWahl}
                onChange={(e) => {
                  setzeConnectorWahl(e.target.value);
                }}
              >
                <option value="">{t("Bitte wählen", "Please choose")}</option>
                {andere.map((c: ConnectorInfo) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({partnerKurz(c.did)})
                  </option>
                ))}
              </Auswahl>
            </Feldgruppe>
            <Knopf type="submit" disabled={laeuft || connectorWahl === ""}>
              {t("Katalog abrufen", "Request catalog")}
            </Knopf>
          </form>
        )}
        {quelle === "foederiert" && (
          <div>
            <Knopf disabled={laeuft} onClick={() => void foederiert()}>
              {laeuft ? t("Lädt …", "Loading …") : t("Federated Catalog laden", "Load federated catalog")}
            </Knopf>
          </div>
        )}
        {quelle === "hand" && (zuletzt.length > 0 || eigene) && (
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">{t("Schnellwahl", "Quick pick")}</span>
            <div className="flex flex-wrap gap-2">
              {eigene && aktiv?.did !== undefined && (
                <button
                  type="button"
                  className="border border-linie px-3 py-1.5 text-left text-[12px] hover:bg-text/5"
                  title={aktiv.protocolUrl}
                  onClick={() => {
                    setzeDid(aktiv.did ?? "");
                    setzeAdresse(aktiv.protocolUrl);
                  }}
                >
                  <span className="font-semibold">{t("Eigener Connector", "Own connector")}</span> · {partnerKurz(aktiv.did)}
                </button>
              )}
              {zuletzt.map((p) => (
                <button
                  key={`${p.did}|${p.adresse}`}
                  type="button"
                  className="border border-linie px-3 py-1.5 text-left text-[12px] hover:bg-text/5"
                  title={`${p.did}\n${p.adresse}`}
                  onClick={() => {
                    setzeDid(p.did);
                    setzeAdresse(p.adresse);
                    void abfragen(p.did, p.adresse);
                  }}
                >
                  <span className="font-semibold">{partnerKurz(p.did)}</span> · {new URL(p.adresse).host}
                </button>
              ))}
            </div>
          </div>
        )}
        {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
      </Abschnitt>

      {ergebnis === null && fehler === null && !laeuft && (
        <p className="py-6 text-center text-sm text-text-hinweis">
          {t("Noch kein Katalog abgefragt. Partner oben eintragen oder aus der Schnellwahl nehmen.", "No catalog requested yet. Enter a partner above or use the quick pick.")}
        </p>
      )}

      {ergebnis !== null && (
        <>
          <Werkzeugleiste
            zaehler={
              <span className="flex flex-wrap items-center gap-2">
                {t(`${String(l.gefiltert.length)} von ${String(l.gesamt)} Angeboten`, `${String(l.gefiltert.length)} of ${String(l.gesamt)} offers`)} · {partnerKurz(ergebnis.partner)} · {datum(ergebnis.zeit)}
                <JsonKnopf wert={ergebnis.roh} titel={t("Katalog (Rohdaten)", "Catalog (raw)")} dateiname="katalog.json" />
              </span>
            }
          >
            <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("Asset, Anbieter, Format …", "Asset, provider, format …")} />
          </Werkzeugleiste>
          {l.gesamt === 0 ? (
            <Hinweis ton="info">
              {t(`Der Katalog von „${partnerKurz(ergebnis.partner)}“ ist leer: es gibt kein Angebot für uns.`, `The catalog of “${partnerKurz(ergebnis.partner)}” is empty: there is no offer for us.`)}
            </Hinweis>
          ) : (
            <Tabellenflaeche>
              <table className="w-full border-collapse text-[14px] sm:min-w-[900px]">
                <thead className="max-sm:hidden">
                  <tr>
                    <Kopfzelle>{t("Angebot", "Offer")}</Kopfzelle>
                    <Kopfzelle>{t("Anbieter", "Provider")}</Kopfzelle>
                    <Kopfzelle>{t("Formate", "Formats")}</Kopfzelle>
                    <Kopfzelle>{t("Bedingungen", "Terms")}</Kopfzelle>
                    <Kopfzelle />
                  </tr>
                </thead>
                <tbody>
                  {l.sichtbar.map((a) => {
                    const d = a.datensatz;
                    const angebote = alsListe(lies(d, "hasPolicy"));
                    return (
                      <Reihe key={`${a.anbieter}|${id(d)}`}>
                        <Zelle>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="font-semibold">{liesText(d, "name") ?? id(d)}</span>
                            <Mono className="text-text-hinweis">{id(d)}</Mono>
                            {liesText(d, "description") !== undefined && <span className="text-[13px] text-text-zweit">{liesText(d, "description")}</span>}
                            <span className="text-[12px] text-text-hinweis">
                              {[liesText(d, "contenttype"), liesText(d, "version") !== undefined ? `v${liesText(d, "version") ?? ""}` : undefined].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                        </Zelle>
                        <Zelle titel={t("Anbieter", "Provider")}>
                          <span title={a.anbieter} className="text-[13px] font-semibold">
                            {partnerKurz(a.anbieter)}
                          </span>
                        </Zelle>
                        <Zelle titel={t("Formate", "Formats")}>
                          <div className="flex flex-wrap gap-1">
                            {formate(d).map((f) => (
                              <Etikett key={f}>{f}</Etikett>
                            ))}
                          </div>
                        </Zelle>
                        <Zelle titel={t("Bedingungen", "Terms")}>
                          <div className="flex flex-col gap-1">
                            {angebote.length > 1 && <span className="text-[12px] text-text-hinweis">{t(`${String(angebote.length)} Angebote`, `${String(angebote.length)} offers`)}</span>}
                            <PolicyLesbar policy={angebote[0]} kompakt />
                          </div>
                        </Zelle>
                        <Zelle className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <JsonKnopf wert={d} titel={liesText(d, "name") ?? id(d)} dateiname={`dataset-${id(d)}.json`} />
                            <Knopf
                              className="h-9 px-3.5 text-[13px]"
                              onClick={() => {
                                setzeVerhandeln(a);
                              }}
                            >
                              {t("Verhandeln", "Negotiate")}
                            </Knopf>
                          </div>
                        </Zelle>
                      </Reihe>
                    );
                  })}
                </tbody>
              </table>
            </Tabellenflaeche>
          )}
          {l.gesamt > 0 && <Fusszeile liste={l} />}
        </>
      )}

      <Schaufenster
        offen={verhandeln !== null}
        aufOffen={(o) => {
          if (!o) setzeVerhandeln(null);
        }}
        titel={verhandeln !== null ? `${t("Verhandeln", "Negotiate")}: ${liesText(verhandeln.datensatz, "name") ?? id(verhandeln.datensatz)}` : ""}
        breit
      >
        {verhandeln !== null && aktiv !== null && (
          <Verhandeln
            angebot={verhandeln}
            connector={aktiv}
            aufFertig={() => {
              melde("erfolg", t("Vertrag abgeschlossen.", "Contract concluded."));
            }}
          />
        )}
      </Schaufenster>
    </>
  );
}

const SCHRITTE = ["INITIAL", "REQUESTED", "OFFERED", "ACCEPTED", "AGREED", "VERIFIED", "FINALIZED"];
const ZWISCHEN: Record<string, string> = {
  REQUESTING: "INITIAL",
  OFFERING: "REQUESTED",
  ACCEPTING: "OFFERED",
  AGREEING: "ACCEPTED",
  VERIFYING: "AGREED",
  FINALIZING: "VERIFIED",
};

/** Angebot waehlen, Verhandlung starten und bis FINALIZED oder TERMINATED begleiten. */
function Verhandeln({ angebot, connector, aufFertig }: { angebot: Angebot; connector: ConnectorInfo; aufFertig: () => void }) {
  const t = useT();
  const d = angebot.datensatz;
  const angebote = alsListe<JsonObjekt>(lies(d, "hasPolicy"));
  const [wahl, setzeWahl] = useState(0);
  const [verhandlung, setzeVerhandlung] = useState<JsonObjekt | null>(null);
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);
  const zustand = liesText(verhandlung, "state");
  const abgebrochen = zustand === "TERMINATED" || zustand === "TERMINATING";
  const fertig = zustand === "FINALIZED";

  useEffect(() => {
    if (verhandlung === null || fertig || abgebrochen) return;
    const nid = id(verhandlung);
    const timer = setTimeout(() => {
      mgmt<JsonObjekt>(connector.id, `contractnegotiations/${encodeURIComponent(nid)}`)
        .then((n) => {
          setzeVerhandlung(n);
          if (liesText(n, "state") === "FINALIZED") aufFertig();
        })
        .catch((e: unknown) => {
          setzeFehler(fehlerText(alsFehler(e)));
        });
    }, 800);
    return () => {
      clearTimeout(timer);
    };
  }, [verhandlung, fertig, abgebrochen, connector.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function starten() {
    const gewaehlt = angebote[wahl];
    if (gewaehlt === undefined) {
      setzeFehler(t("Kein Angebot gewählt!", "No offer selected!"));
      return;
    }
    const { "@type": _typ, "@context": _k, ...regeln } = gewaehlt;
    const zusatz = alsListe<unknown>(angebot.kontext).filter((k) => typeof k === "object" && k !== null);
    const koerper = {
      "@context": KONTEXT,
      "@type": "ContractRequest",
      counterPartyAddress: angebot.adresse,
      counterPartyId: angebot.anbieter,
      protocol: connector.protocolVersion,
      policy: {
        "@context": ["http://www.w3.org/ns/odrl.jsonld", ...zusatz.map((k) => ({ ...(k as JsonObjekt), "@vocab": undefined }))],
        ...regeln,
        "@type": "odrl:Offer",
        assigner: angebot.anbieter,
        target: id(d),
      },
    };
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      const antwort = await post<JsonObjekt>(connector.id, "contractnegotiations", koerper);
      setzeVerhandlung({ "@id": id(antwort), state: "INITIAL" });
    } catch (e) {
      setzeFehler(fehlerText(alsFehler(e)));
    } finally {
      setzeLaeuft(false);
    }
  }

  const sichtbareFelder = Object.entries(d).filter(([k]) => !["@id", "@type", "hasPolicy", "odrl:hasPolicy", "distribution", "dcat:distribution", "@context"].includes(k));

  return (
    <div className="flex min-h-0 flex-col gap-5 overflow-y-auto">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-4">
          <Abschnitt titel={t("Angebot", "Offer")}>
            <Werte
              eintraege={[
                ["Asset", <Mono key="a">{id(d)}</Mono>],
                [t("Anbieter", "Provider"), <span key="p" title={angebot.anbieter}>{angebot.anbieter}</span>],
                [t("Adresse", "Address"), <Mono key="ad">{angebot.adresse}</Mono>],
                [t("Formate", "Formats"), formate(d).join(", ")],
                ...sichtbareFelder.map(([k, w]) => [k, typeof w === "string" ? w : JSON.stringify(w)] as [string, string]),
              ]}
            />
          </Abschnitt>
        </div>
        <div className="flex flex-col gap-4">
          <Abschnitt titel={t(`Angebote (${String(angebote.length)})`, `Offers (${String(angebote.length)})`)}>
            <div role="radiogroup" className="flex flex-col gap-2">
              {angebote.map((o, i) => (
                <label key={id(o) || i} className={cn("flex cursor-pointer flex-col gap-2 border p-3", wahl === i ? "border-primaer bg-primaer-grund" : "border-linie")}>
                  <span className="flex items-center gap-2 text-[14px] font-semibold">
                    <input
                      type="radio"
                      name="angebot"
                      checked={wahl === i}
                      disabled={verhandlung !== null}
                      onChange={() => {
                        setzeWahl(i);
                      }}
                      className="accent-[var(--color-primaer)]"
                    />
                    {t("Angebot", "Offer")} {i + 1}
                  </span>
                  <PolicyLesbar policy={o} kompakt />
                </label>
              ))}
            </div>
            {angebote[wahl] !== undefined && (
              <details>
                <summary className="cursor-pointer text-[13px] font-semibold text-primaer-dunkel">{t("Policy als JSON", "Policy as JSON")}</summary>
                <div className="mt-2">
                  <JsonAnsicht wert={angebote[wahl]} hoehe="max-h-64" dateiname="angebot.json" />
                </div>
              </details>
            )}
          </Abschnitt>
        </div>
      </div>

      {verhandlung !== null && (
        <Abschnitt titel={t("Verhandlung", "Negotiation")} rechts={<Mono className="text-text-hinweis">{id(verhandlung)}</Mono>}>
          <Schrittleiste schritte={SCHRITTE} aktuell={abgebrochen ? (ZWISCHEN[zustand ?? ""] ?? undefined) : (ZWISCHEN[zustand ?? ""] ?? zustand)} abgebrochen={abgebrochen} />
          {abgebrochen && (
            <Hinweis ton="fehler">
              {t("Der Partner hat die Verhandlung abgebrochen.", "The partner terminated the negotiation.")} {liesText(verhandlung, "errorDetail") ?? ""}
            </Hinweis>
          )}
          {fertig && (
            <Hinweis ton="erfolg">
              <span className="flex flex-wrap items-center gap-3">
                {t("Vertrag abgeschlossen.", "Contract concluded.")}
                <Link to={`/vertraege/${encodeURIComponent(liesText(verhandlung, "contractAgreementId") ?? "")}`} className={knopfKlassen("primaer", "h-9 px-3.5 text-[13px]")}>
                  {t("Zum Vertrag", "Go to contract")}
                </Link>
              </span>
            </Hinweis>
          )}
          {!fertig && !abgebrochen && (
            <span className="flex items-center gap-2 text-[13px] text-text-hinweis">
              <Marke text={zustand ?? "…"} ton="warnung" /> {t("Wartet auf den Partner …", "Waiting for the partner …")}
            </span>
          )}
        </Abschnitt>
      )}

      {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
      {verhandlung === null && (
        <div className="flex justify-end">
          <Knopf disabled={laeuft || angebote.length === 0} onClick={() => void starten()}>
            {laeuft ? t("Startet …", "Starting …") : t("Verhandlung starten", "Start negotiation")}
          </Knopf>
        </div>
      )}
    </div>
  );
}
