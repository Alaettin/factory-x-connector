import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, Zustand } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Marke, Mono, Pfeillink, Werte } from "../bausteine/anzeige.js";
import { Rueckfrage, Schaufenster } from "../bausteine/dialog.js";
import { JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Segmente, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { DatenAnsehen } from "../bausteine/transferablauf.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { useConnector } from "../lib/connector.js";
import { KONTEXT, id, liesText, liste, mgmt, post, type JsonObjekt, type Kriterium } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { datum, transferTon } from "../lib/format.js";
import { useMelde } from "../lib/meldungen.js";
import { PULL } from "../lib/transfer.js";
import { richtungText } from "./Verhandlungen.js";

type Richtung = "alle" | "CONSUMER" | "PROVIDER";

export function Transfers() {
  const t = useT();
  const [p, setzeP] = useSearchParams();
  const richtung = (["CONSUMER", "PROVIDER", "alle"].includes(p.get("richtung") ?? "") ? p.get("richtung") : "CONSUMER") as Richtung;
  const daten = useEdc(
    (c) => {
      const filter: Kriterium[] = richtung === "alle" ? [] : [{ operandLeft: "type", operator: "=", operandRight: richtung }];
      return liste(c, "transferprocesses", filter, { feld: "stateTimestamp", richtung: "DESC" });
    },
    [richtung],
  );
  const passt = useCallback(
    (tp: JsonObjekt, s: string) =>
      [id(tp), liesText(tp, "assetId"), liesText(tp, "state"), liesText(tp, "transferType"), liesText(tp, "contractId"), liesText(tp, "errorDetail")]
        .filter((x): x is string => typeof x === "string")
        .some((x) => x.toLowerCase().includes(s)),
    [],
  );
  const l = useListe(daten.daten ?? [], passt);
  const aktivZahl = (daten.daten ?? []).filter((x) => liesText(x, "state") === "STARTED").length;

  return (
    <>
      <Seitenkopf
        titel="Transfers"
        beschreibung={t(
          "Jeder Datentransfer mit Zustand. Offene Pull-Transfers lassen sich hier direkt lesen, laufende anhalten oder beenden.",
          "Every data transfer with its state. Open pull transfers can be read here, running ones suspended or terminated.",
        )}
      >
        <Knopf art="rand" onClick={daten.neu}>
          {t("Aktualisieren", "Refresh")}
        </Knopf>
      </Seitenkopf>
      <Werkzeugleiste zaehler={t(`${String(l.gesamt)} gesamt · ${String(aktivZahl)} aktiv`, `${String(l.gesamt)} total · ${String(aktivZahl)} active`)}>
        <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("ID, Zustand, Art, Asset, Vertrag …", "ID, state, type, asset, contract …")} />
        <Segmente
          label={t("Richtung", "Direction")}
          wert={richtung}
          aufWert={(w) => {
            const neu = new URLSearchParams(p);
            if (w === "CONSUMER") neu.delete("richtung");
            else neu.set("richtung", w);
            neu.delete("seite");
            setzeP(neu, { replace: true });
          }}
          optionen={[
            { wert: "CONSUMER", text: t("Bezogen", "Received"), titel: t("Transfers für Assets, die du beziehst", "Transfers for assets you receive") },
            { wert: "PROVIDER", text: t("Angeboten", "Provided"), titel: t("Transfers für Assets, die du anbietest", "Transfers for assets you provide") },
            { wert: "alle", text: t("Alle", "All") },
          ]}
        />
      </Werkzeugleiste>
      <Zustand
        laedt={daten.laedt && daten.daten === null}
        fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}
        leer={l.gefiltert.length === 0}
        leerText={
          l.gesamt === 0
            ? t("Keine Transfers gefunden. Den ersten startet „Daten ansehen“ unter Verträge.", "No transfers found. “View data” under Contracts starts the first one.")
            : t("Keine Treffer.", "No matches.")
        }
      >
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[940px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>Asset</Kopfzelle>
                <Kopfzelle>{t("Zustand", "State")}</Kopfzelle>
                <Kopfzelle>{t("Art", "Type")}</Kopfzelle>
                <Kopfzelle>{t("Geändert", "State changed")}</Kopfzelle>
                <Kopfzelle>{t("Vertrag", "Contract")}</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {l.sichtbar.map((tp) => {
                const tid = id(tp);
                const z = liesText(tp, "state");
                return (
                  <Reihe key={tid}>
                    <Zelle>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Mono className="font-semibold">{liesText(tp, "assetId") ?? ""}</Mono>
                        <Mono className="text-text-hinweis">{tid}</Mono>
                        {liesText(tp, "errorDetail") !== undefined && <span className="text-[12px] text-fehler">{liesText(tp, "errorDetail")}</span>}
                      </div>
                    </Zelle>
                    <Zelle titel={t("Zustand", "State")}>
                      <Marke text={z ?? "?"} ton={transferTon(z)} />
                    </Zelle>
                    <Zelle titel={t("Art", "Type")}>
                      <div className="flex flex-col items-start gap-1">
                        <Etikett>{liesText(tp, "transferType") ?? ""}</Etikett>
                        {richtung === "alle" && <span className="text-[12px] text-text-hinweis">{richtungText(liesText(tp, "type"), t)}</span>}
                      </div>
                    </Zelle>
                    <Zelle titel={t("Geändert", "State changed")}>
                      <span className="text-[13px] whitespace-nowrap">{datum(tp["stateTimestamp"] as number)}</span>
                    </Zelle>
                    <Zelle titel={t("Vertrag", "Contract")}>
                      <Link to={`/vertraege/${encodeURIComponent(liesText(tp, "contractId") ?? "")}`} className="font-mono text-[11px] hover:underline">
                        {(liesText(tp, "contractId") ?? "").slice(0, 13)}…
                      </Link>
                    </Zelle>
                    <Zelle className="text-right">
                      <Pfeillink zu={`/transfers/${encodeURIComponent(tid)}`}>{t("Ansehen", "View")}</Pfeillink>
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

type Aktion = "terminate" | "suspend" | "resume" | "deprovision";

export function TransferDetail() {
  const t = useT();
  const melde = useMelde();
  const { aktiv } = useConnector();
  const { id: tid = "" } = useParams();
  const [aktion, setzeAktion] = useState<Aktion | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [daten, setzeDaten] = useState(false);
  const abruf = useEdc((c) => mgmt<JsonObjekt>(c, `transferprocesses/${encodeURIComponent(tid)}`), [tid]);
  const tp = abruf.daten;
  const z = liesText(tp, "state");

  /*
   * Nach einer Aktion so lange nachfragen, bis sich der Zustand aendert (hoechstens 30 s).
   * Der Connector arbeitet die Anforderung asynchron ab; ein einmaliges Nachladen nach einer
   * Sekunde zeigte beim Fortsetzen noch SUSPENDED.
   */
  const [wartetAuf, setzeWartetAuf] = useState<string | null>(null);
  const [gewartetSeit, setzeGewartetSeit] = useState(0);
  useEffect(() => {
    if (wartetAuf === null) return;
    // Zwischenzustaende wie RESUMED oder TERMINATING zaehlen noch nicht als Ergebnis.
    if (z !== wartetAuf && ["STARTED", "SUSPENDED", "COMPLETED", "TERMINATED", "DEPROVISIONED"].includes(z ?? "")) {
      setzeWartetAuf(null);
      return;
    }
    if (gewartetSeit === 0) setzeGewartetSeit(Date.now());
    if (gewartetSeit !== 0 && Date.now() - gewartetSeit > 30_000) {
      setzeWartetAuf(null);
      return;
    }
    const timer = setTimeout(abruf.neu, 1500);
    return () => {
      clearTimeout(timer);
    };
  }, [wartetAuf, z, tp, gewartetSeit, abruf.neu]);

  const aktionen: Record<Aktion, { de: string; en: string; typ: string; frage: [string, string]; gefahr: boolean; erlaubt: boolean }> = {
    terminate: {
      de: "Beenden",
      en: "Terminate",
      typ: "TerminateTransfer",
      frage: ["Der Transfer wird endgültig beendet; der Zugang zu den Daten erlischt.", "The transfer ends for good; access to the data expires."],
      gefahr: true,
      erlaubt: !["TERMINATED", "COMPLETED", "DEPROVISIONED"].includes(z ?? ""),
    },
    suspend: {
      de: "Anhalten",
      en: "Suspend",
      typ: "SuspendTransfer",
      frage: ["Der Transfer pausiert und lässt sich später fortsetzen.", "The transfer pauses and can be resumed later."],
      gefahr: false,
      erlaubt: z === "STARTED",
    },
    resume: {
      de: "Fortsetzen",
      en: "Resume",
      typ: "ResumeTransfer",
      frage: ["Der angehaltene Transfer läuft weiter.", "The suspended transfer continues."],
      gefahr: false,
      erlaubt: z === "SUSPENDED",
    },
    deprovision: {
      de: "Deprovision",
      en: "Deprovision",
      typ: "DeprovisionTransfer",
      frage: ["Bereitgestellte Ressourcen (etwa Ziel-Buckets) werden wieder abgebaut.", "Provisioned resources (such as destination buckets) are torn down."],
      gefahr: true,
      erlaubt: ["COMPLETED", "TERMINATED"].includes(z ?? ""),
    },
  };
  const a = aktion !== null ? aktionen[aktion] : null;

  return (
    <>
      <div className="text-[13px]">
        <Link to="/transfers" className="text-primaer-dunkel hover:underline">
          ← Transfers
        </Link>
      </div>
      <Zustand laedt={abruf.laedt && tp === null} fehler={abruf.fehler === null ? null : { message: fehlerText(abruf.fehler) }}>
        {tp !== null && (
          <>
            <Seitenkopf titel="Transfer" beschreibung={<Mono>{tid}</Mono>}>
              <JsonKnopf wert={tp} titel="Transfer" dateiname={`transfer-${tid}.json`} />
              <Knopf art="rand" className="h-9 px-3.5 text-[13px]" onClick={abruf.neu}>
                {t("Aktualisieren", "Refresh")}
              </Knopf>
              {(Object.keys(aktionen) as Aktion[])
                .filter((k) => aktionen[k].erlaubt)
                .map((k) => (
                  <Knopf
                    key={k}
                    art={aktionen[k].gefahr ? "gefahr" : "rand"}
                    className="h-9 px-3.5 text-[13px]"
                    onClick={() => {
                      setzeFehler(null);
                      setzeAktion(k);
                    }}
                  >
                    {t(aktionen[k].de, aktionen[k].en)}
                  </Knopf>
                ))}
              {liesText(tp, "type") === "CONSUMER" && z === "STARTED" && liesText(tp, "transferType") === PULL && (
                <Knopf
                  className="h-9 px-3.5 text-[13px]"
                  onClick={() => {
                    setzeDaten(true);
                  }}
                >
                  {t("Daten ansehen", "View data")}
                </Knopf>
              )}
            </Seitenkopf>
            {liesText(tp, "errorDetail") !== undefined && <Hinweis ton="fehler">{liesText(tp, "errorDetail")}</Hinweis>}
            <div className="grid gap-6 lg:grid-cols-2">
              <Abschnitt titel={t("Eigenschaften", "Properties")}>
                <Werte
                  eintraege={[
                    [t("Zustand", "State"), <Marke key="z" text={z ?? "?"} ton={transferTon(z)} />],
                    [t("Geändert", "Updated"), datum(tp["stateTimestamp"] as number)],
                    [t("Richtung", "Direction"), richtungText(liesText(tp, "type"), t)],
                    [t("Art", "Type"), liesText(tp, "transferType")],
                    ["Asset", <Mono key="a">{liesText(tp, "assetId") ?? ""}</Mono>],
                    [
                      t("Vertrag", "Contract"),
                      <Link key="v" to={`/vertraege/${encodeURIComponent(liesText(tp, "contractId") ?? "")}`} className="font-mono text-xs hover:underline">
                        {liesText(tp, "contractId")}
                      </Link>,
                    ],
                    ["Correlation ID", liesText(tp, "correlationId")],
                    ["Callbacks", (tp["callbackAddresses"] as unknown[] | undefined)?.length ? JSON.stringify(tp["callbackAddresses"]) : undefined],
                  ]}
                />
              </Abschnitt>
              <Abschnitt titel={t("Datenziel", "Data destination")}>
                {tp["dataDestination"] === undefined ? (
                  <span className="text-[13px] text-text-hinweis">{t("Keine Angaben", "No data available")}</span>
                ) : (
                  <Werte
                    eintraege={Object.entries(tp["dataDestination"] as JsonObjekt).map(([k, w]) => [
                      k,
                      ["secretAccessKey", "authCode", "authorization"].includes(k) ? "••••••" : <Mono key={k}>{typeof w === "string" ? w : JSON.stringify(w)}</Mono>,
                    ])}
                  />
                )}
              </Abschnitt>
              <Abschnitt titel={t("Private Eigenschaften", "Private properties")} className="lg:col-span-2">
                {Object.keys((tp["privateProperties"] ?? {}) as JsonObjekt).length === 0 ? (
                  <span className="text-[13px] text-text-hinweis">{t("Keine Angaben", "No data available")}</span>
                ) : (
                  <Werte eintraege={Object.entries(tp["privateProperties"] as JsonObjekt).map(([k, w]) => [k, <Mono key={k}>{typeof w === "string" ? w : JSON.stringify(w)}</Mono>])} />
                )}
              </Abschnitt>
            </div>
          </>
        )}
      </Zustand>
      <Rueckfrage
        offen={a !== null}
        aufOffen={(o) => {
          if (!o) setzeAktion(null);
        }}
        titel={a !== null ? t(`Transfer: ${a.de}?`, `Transfer: ${a.en}?`) : ""}
        bestaetigenText={a !== null ? t(a.de, a.en) : ""}
        art={a?.gefahr === true ? "gefahr" : "primaer"}
        laeuft={laeuft}
        fehler={fehler}
        aufBestaetigen={() => {
          if (aktiv === null || aktion === null || a === null) return;
          setzeLaeuft(true);
          setzeFehler(null);
          post(aktiv.id, `transferprocesses/${encodeURIComponent(tid)}/${aktion}`, {
            "@context": KONTEXT,
            "@type": a.typ,
            "@id": tid,
            reason: `${a.en} in the Factory-X dashboard`,
          })
            .then(() => {
              melde("info", t(`${a.de} angefordert.`, `${a.en} requested.`));
              setzeAktion(null);
              setzeGewartetSeit(0);
              setzeWartetAuf(z ?? "");
            })
            .catch((e: unknown) => {
              setzeFehler(fehlerText(e as Error));
            })
            .finally(() => {
              setzeLaeuft(false);
            });
        }}
      >
        <p>{a !== null ? t(a.frage[0], a.frage[1]) : ""}</p>
      </Rueckfrage>
      <Schaufenster offen={daten} aufOffen={setzeDaten} titel={t("Daten ansehen", "View data")} breit>
        {daten && aktiv !== null && <DatenAnsehen connectorId={aktiv.id} transferId={tid} />}
      </Schaufenster>
    </>
  );
}
