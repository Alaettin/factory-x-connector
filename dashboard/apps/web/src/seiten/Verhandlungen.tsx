import { useCallback, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, Zustand, knopfKlassen } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Marke, Mono, Pfeillink, Werte } from "../bausteine/anzeige.js";
import { Rueckfrage } from "../bausteine/dialog.js";
import { JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Segmente, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { useConnector } from "../lib/connector.js";
import { KONTEXT, id, liesText, liste, mgmt, partnerKurz, post, type JsonObjekt, type Kriterium } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { VERHANDLUNG_LAEUFT, datum, verhandlungTon } from "../lib/format.js";
import { useMelde } from "../lib/meldungen.js";

type Richtung = "alle" | "CONSUMER" | "PROVIDER";

export function richtungText(typ: string | undefined, t: (de: string, en: string) => string): string {
  return typ === "CONSUMER" ? t("Bezogen", "Received") : typ === "PROVIDER" ? t("Angeboten", "Provided") : "";
}

/** Abbrechen einer laufenden Verhandlung, mit Rueckfrage. */
function AbbrechenKnopf({ nid, aufFertig }: { nid: string; aufFertig: () => void }) {
  const t = useT();
  const melde = useMelde();
  const { aktiv } = useConnector();
  const [offen, setzeOffen] = useState(false);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);
  return (
    <>
      <Knopf
        art="rand"
        className="h-9 px-3.5 text-[13px]"
        onClick={() => {
          setzeOffen(true);
        }}
      >
        {t("Abbrechen", "Terminate")}
      </Knopf>
      <Rueckfrage
        offen={offen}
        aufOffen={setzeOffen}
        titel={t("Verhandlung abbrechen?", "Terminate negotiation?")}
        bestaetigenText={t("Verhandlung abbrechen", "Terminate negotiation")}
        art="gefahr"
        laeuft={laeuft}
        fehler={fehler}
        aufBestaetigen={() => {
          if (aktiv === null) return;
          setzeLaeuft(true);
          setzeFehler(null);
          post(aktiv.id, `contractnegotiations/${encodeURIComponent(nid)}/terminate`, {
            "@context": KONTEXT,
            "@type": "TerminateNegotiation",
            "@id": nid,
            reason: "Terminated in the Factory-X dashboard",
          })
            .then(() => {
              melde("info", t("Abbruch angefordert.", "Termination requested."));
              setzeOffen(false);
              aufFertig();
            })
            .catch((e: unknown) => {
              setzeFehler(fehlerText(e as Error));
            })
            .finally(() => {
              setzeLaeuft(false);
            });
        }}
      >
        <p>{t("Der Partner wird informiert. Ein abgebrochener Vertrag lässt sich nicht fortsetzen.", "The partner is informed. A terminated negotiation cannot be resumed.")}</p>
      </Rueckfrage>
    </>
  );
}

export function Verhandlungen() {
  const t = useT();
  const [p, setzeP] = useSearchParams();
  const richtung = (["CONSUMER", "PROVIDER"].includes(p.get("richtung") ?? "") ? p.get("richtung") : "alle") as Richtung;
  const daten = useEdc(
    (c) => {
      const filter: Kriterium[] = richtung === "alle" ? [] : [{ operandLeft: "type", operator: "=", operandRight: richtung }];
      return liste(c, "contractnegotiations", filter, { feld: "createdAt", richtung: "DESC" });
    },
    [richtung],
  );
  const passt = useCallback(
    (n: JsonObjekt, s: string) =>
      [id(n), liesText(n, "assetId"), liesText(n, "counterPartyId"), liesText(n, "state"), liesText(n, "errorDetail")]
        .filter((x): x is string => typeof x === "string")
        .some((x) => x.toLowerCase().includes(s)),
    [],
  );
  const l = useListe(daten.daten ?? [], passt);
  const laufend = (daten.daten ?? []).filter((n) => VERHANDLUNG_LAEUFT.includes(liesText(n, "state") ?? "")).length;
  const abgebrochen = (daten.daten ?? []).filter((n) => liesText(n, "state") === "TERMINATED").length;

  return (
    <>
      <Seitenkopf
        titel={t("Verhandlungen", "Negotiations")}
        beschreibung={t(
          "Jede Vertragsverhandlung, auch laufende und abgebrochene. Ein Abbruch nennt hier seinen Grund.",
          "Every contract negotiation, including running and terminated ones. A termination shows its reason here.",
        )}
      />
      <Werkzeugleiste
        zaehler={t(
          `${String(l.gesamt)} gesamt · ${String(laufend)} laufend · ${String(abgebrochen)} abgebrochen`,
          `${String(l.gesamt)} total · ${String(laufend)} running · ${String(abgebrochen)} terminated`,
        )}
      >
        <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("Asset, Partner, Zustand …", "Asset, partner, state …")} />
        <Segmente
          label={t("Richtung", "Direction")}
          wert={richtung}
          aufWert={(w) => {
            const neu = new URLSearchParams(p);
            if (w === "alle") neu.delete("richtung");
            else neu.set("richtung", w);
            neu.delete("seite");
            setzeP(neu, { replace: true });
          }}
          optionen={[
            { wert: "alle", text: t("Alle", "All") },
            { wert: "CONSUMER", text: t("Bezogen", "Received") },
            { wert: "PROVIDER", text: t("Angeboten", "Provided") },
          ]}
        />
      </Werkzeugleiste>
      <Zustand
        laedt={daten.laedt && daten.daten === null}
        fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}
        leer={l.gefiltert.length === 0}
        leerText={l.gesamt === 0 ? t("Noch keine Verhandlungen. Starte eine im Katalog.", "No negotiations yet. Start one in the catalog.") : t("Keine Treffer.", "No matches.")}
      >
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[900px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>Asset</Kopfzelle>
                <Kopfzelle>{t("Richtung", "Direction")}</Kopfzelle>
                <Kopfzelle>{t("Partner", "Partner")}</Kopfzelle>
                <Kopfzelle>{t("Zustand", "State")}</Kopfzelle>
                <Kopfzelle>{t("Begonnen", "Started")}</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {l.sichtbar.map((n) => {
                const nid = id(n);
                const zustand = liesText(n, "state");
                return (
                  <Reihe key={nid}>
                    <Zelle>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Mono className="font-semibold">{liesText(n, "assetId") ?? ""}</Mono>
                        {liesText(n, "errorDetail") !== undefined && <span className="text-[12px] text-fehler">{liesText(n, "errorDetail")}</span>}
                      </div>
                    </Zelle>
                    <Zelle titel={t("Richtung", "Direction")}>
                      <Etikett>{richtungText(liesText(n, "type"), t)}</Etikett>
                    </Zelle>
                    <Zelle titel={t("Partner", "Partner")}>
                      <span title={liesText(n, "counterPartyId")} className="text-[13px]">
                        {partnerKurz(liesText(n, "counterPartyId"))}
                      </span>
                    </Zelle>
                    <Zelle titel={t("Zustand", "State")}>
                      <Marke text={zustand ?? "?"} ton={verhandlungTon(zustand)} />
                    </Zelle>
                    <Zelle titel={t("Begonnen", "Started")}>
                      <span className="text-[13px] whitespace-nowrap">{datum(n["createdAt"] as number | undefined)}</span>
                    </Zelle>
                    <Zelle className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-3">
                        {zustand === "FINALIZED" && liesText(n, "contractAgreementId") !== undefined && (
                          <Pfeillink zu={`/vertraege/${encodeURIComponent(liesText(n, "contractAgreementId") ?? "")}`}>{t("Vertrag", "Contract")}</Pfeillink>
                        )}
                        <Pfeillink zu={`/verhandlungen/${encodeURIComponent(nid)}`}>{t("Ansehen", "View")}</Pfeillink>
                      </div>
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

export function VerhandlungDetail() {
  const t = useT();
  const { id: nid = "" } = useParams();
  const daten = useEdc((c) => mgmt<JsonObjekt>(c, `contractnegotiations/${encodeURIComponent(nid)}`), [nid]);
  const n = daten.daten;
  const zustand = liesText(n, "state");

  return (
    <>
      <div className="text-[13px]">
        <Link to="/verhandlungen" className="text-primaer-dunkel hover:underline">
          ← {t("Verhandlungen", "Negotiations")}
        </Link>
      </div>
      <Zustand laedt={daten.laedt && n === null} fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}>
        {n !== null && (
          <>
            <Seitenkopf titel={t("Verhandlung", "Negotiation")}>
              <JsonKnopf wert={n} titel={`${t("Verhandlung", "Negotiation")} ${nid}`} dateiname={`verhandlung-${nid}.json`} />
              <Knopf art="rand" className="h-9 px-3.5 text-[13px]" onClick={daten.neu}>
                {t("Aktualisieren", "Refresh")}
              </Knopf>
              {VERHANDLUNG_LAEUFT.includes(zustand ?? "") && <AbbrechenKnopf nid={nid} aufFertig={daten.neu} />}
              {zustand === "FINALIZED" && (
                <Link to={`/vertraege/${encodeURIComponent(liesText(n, "contractAgreementId") ?? "")}`} className={knopfKlassen("primaer", "h-9 px-3.5 text-[13px]")}>
                  {t("Zum Vertrag", "Go to contract")}
                </Link>
              )}
            </Seitenkopf>
            {liesText(n, "errorDetail") !== undefined && <Hinweis ton="fehler">{liesText(n, "errorDetail")}</Hinweis>}
            <Abschnitt titel={t("Details", "Details")}>
              <Werte
                eintraege={[
                  [t("Zustand", "State"), <Marke key="z" text={zustand ?? "?"} ton={verhandlungTon(zustand)} />],
                  [t("Richtung", "Direction"), richtungText(liesText(n, "type"), t)],
                  ["Asset", <Mono key="a">{liesText(n, "assetId") ?? ""}</Mono>],
                  [t("Partner", "Partner"), liesText(n, "counterPartyId")],
                  [t("Partner-Adresse", "Partner address"), <Mono key="ad">{liesText(n, "counterPartyAddress") ?? ""}</Mono>],
                  [t("Protokoll", "Protocol"), liesText(n, "protocol")],
                  [t("Begonnen", "Started"), datum(n["createdAt"] as number | undefined)],
                  [t("Vertrag", "Agreement"), liesText(n, "contractAgreementId") !== undefined ? <Mono key="v">{liesText(n, "contractAgreementId") ?? ""}</Mono> : undefined],
                  ["ID", <Mono key="i">{nid}</Mono>],
                  ["Correlation ID", liesText(n, "correlationId")],
                ]}
              />
            </Abschnitt>
          </>
        )}
      </Zustand>
    </>
  );
}
