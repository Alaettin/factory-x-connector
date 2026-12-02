import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, Zustand } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Marke, Mono, Pfeillink, Werte } from "../bausteine/anzeige.js";
import { Schaufenster } from "../bausteine/dialog.js";
import { JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Segmente, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { PolicyLesbar } from "../bausteine/policy.js";
import { DatenAnsehen, TransferStarten, type VertragKontext } from "../bausteine/transferablauf.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { useConnector, type ConnectorInfo } from "../lib/connector.js";
import { KONTEXT, id, lies, liesText, liste, mgmt, partnerKurz, post, type JsonObjekt } from "../lib/edc.js";
import { useEinstellungen, useT } from "../lib/einstellungen.js";
import { datum, relativ, transferTon, type Ton } from "../lib/format.js";
import { transfersZumVertrag } from "../lib/transfer.js";

type Richtung = "CONSUMER" | "PROVIDER";

interface Vertrag {
  vertrag: JsonObjekt;
  verhandlung: JsonObjekt;
}

interface Info {
  laedt: boolean;
  name?: string;
  transfers?: JsonObjekt[];
}

/** Status des neuesten Transfers als Text, Ton und Erklaerung. */
export function transferStatus(transfers: JsonObjekt[] | undefined, richtung: Richtung, t: (de: string, en: string) => string): { text: string; ton: Ton; hinweis: string } {
  const neuester = transfers?.[0];
  const z = liesText(neuester, "state");
  if (neuester === undefined) {
    return {
      text: t("Noch kein Transfer", "No transfer yet"),
      ton: "neutral",
      hinweis: richtung === "CONSUMER" ? t("Mit „Daten ansehen“ startet der erste.", "“View data” starts the first one.") : t("Der Partner hat noch nichts abgerufen.", "The partner has not fetched anything yet."),
    };
  }
  if (z === "STARTED") {
    return richtung === "CONSUMER"
      ? { text: t("Bereit zum Abruf", "Ready to fetch"), ton: "erfolg", hinweis: t("Ein Pull-Transfer ist offen.", "A pull transfer is open.") }
      : { text: t("Aktiv", "Active"), ton: "erfolg", hinweis: t("Der Partner hat Zugang.", "The partner has access.") };
  }
  if (z === "COMPLETED" || z === "DEPROVISIONED") return { text: t("Abgeschlossen", "Completed"), ton: "info", hinweis: "" };
  if (z === "TERMINATED" || z === "TERMINATING") {
    const fehler = liesText(neuester, "errorDetail");
    return { text: fehler !== undefined ? t("Fehlgeschlagen", "Failed") : t("Beendet", "Terminated"), ton: "fehler", hinweis: fehler ?? "" };
  }
  if (z === "SUSPENDED" || z === "SUSPENDING") return { text: t("Angehalten", "Suspended"), ton: "warnung", hinweis: "" };
  return { text: t("Läuft", "In progress"), ton: transferTon(z), hinweis: z ?? "" };
}

function kontextFuer(c: ConnectorInfo, v: Vertrag, name?: string): VertragKontext {
  return {
    connectorId: c.id,
    vertragId: id(v.vertrag),
    assetId: liesText(v.vertrag, "assetId") ?? "",
    ...(name !== undefined ? { assetName: name } : {}),
    adresse: liesText(v.verhandlung, "counterPartyAddress") ?? "",
    anbieter: liesText(v.vertrag, "providerId") ?? "",
    protokoll: liesText(v.verhandlung, "protocol") ?? c.protocolVersion,
  };
}

/** Asset-Namen: eigene Assets direkt, bezogene aus dem Datensatz des Anbieters; gemerkt je Anbieter. */
const namensspeicher = new Map<string, string>();

async function assetName(c: ConnectorInfo, v: Vertrag, eigene: Map<string, string> | null): Promise<string | undefined> {
  const aid = liesText(v.vertrag, "assetId") ?? "";
  if (eigene !== null) return eigene.get(aid);
  const schluessel = `${c.id}|${liesText(v.vertrag, "providerId") ?? ""}|${aid}`;
  if (namensspeicher.has(schluessel)) return namensspeicher.get(schluessel);
  try {
    const d = await post<JsonObjekt>(c.id, "catalog/dataset/request", {
      "@context": KONTEXT,
      "@type": "DatasetRequest",
      "@id": aid,
      counterPartyAddress: liesText(v.verhandlung, "counterPartyAddress"),
      counterPartyId: liesText(v.vertrag, "providerId"),
      protocol: liesText(v.verhandlung, "protocol") ?? c.protocolVersion,
    });
    const name = liesText(d, "name");
    if (name !== undefined) namensspeicher.set(schluessel, name);
    return name;
  } catch {
    return undefined;
  }
}

export function Vertraege() {
  const t = useT();
  const { sprache } = useEinstellungen();
  const { aktiv } = useConnector();
  const [p, setzeP] = useSearchParams();
  const richtung: Richtung = p.get("richtung") === "PROVIDER" ? "PROVIDER" : "CONSUMER";
  const [infos, setzeInfos] = useState<Record<string, Info>>({});
  const [fenster, setzeFenster] = useState<{ art: "daten" | "transfer"; v: Vertrag; tid?: string } | null>(null);
  const lauf = useRef(0);

  const daten = useEdc(
    async (c) => {
      const verhandlungen = await liste(
        c,
        "contractnegotiations",
        [
          { operandLeft: "type", operator: "=", operandRight: richtung },
          { operandLeft: "state", operator: "=", operandRight: "FINALIZED" },
        ],
        { feld: "createdAt", richtung: "DESC" },
      );
      return Promise.all(
        verhandlungen.map(async (n) => ({ verhandlung: n, vertrag: await mgmt<JsonObjekt>(c, `contractnegotiations/${encodeURIComponent(id(n))}/agreement`) })),
      );
    },
    [richtung],
  );

  // Namen und Transfers im Hintergrund: die Zeilen erscheinen sofort.
  useEffect(() => {
    if (daten.daten === null || aktiv === null) return;
    const meinLauf = ++lauf.current;
    const vorher: Record<string, Info> = {};
    for (const v of daten.daten) vorher[id(v.vertrag)] = { laedt: true };
    setzeInfos(vorher);
    void (async () => {
      const eigene =
        richtung === "PROVIDER"
          ? new Map((await liste(aktiv.id, "assets").catch(() => [] as JsonObjekt[])).map((a) => [id(a), liesText(a["properties"], "name") ?? ""] as const))
          : null;
      await Promise.all(
        (daten.daten ?? []).map(async (v) => {
          const [name, transfers] = await Promise.all([assetName(aktiv, v, eigene), transfersZumVertrag(aktiv.id, id(v.vertrag), richtung).catch(() => [])]);
          if (meinLauf === lauf.current) {
            setzeInfos((alt) => ({ ...alt, [id(v.vertrag)]: { laedt: false, ...(name !== undefined && name !== "" ? { name } : {}), transfers } }));
          }
        }),
      );
    })();
  }, [daten.daten, aktiv, richtung]);

  const aktualisiereTransfers = (vid: string) => {
    if (aktiv === null) return;
    void transfersZumVertrag(aktiv.id, vid, richtung).then((transfers) => {
      setzeInfos((alt) => ({ ...alt, [vid]: { ...alt[vid], laedt: false, transfers } }));
    });
  };

  const passt = useCallback(
    (v: Vertrag, s: string) =>
      [id(v.vertrag), liesText(v.vertrag, "assetId"), liesText(v.vertrag, "providerId"), liesText(v.vertrag, "consumerId"), infos[id(v.vertrag)]?.name]
        .filter((x): x is string => typeof x === "string")
        .some((x) => x.toLowerCase().includes(s)),
    [infos],
  );
  const l = useListe(daten.daten ?? [], passt);

  return (
    <>
      <Seitenkopf
        titel={t("Verträge", "Contracts")}
        beschreibung={t(
          "Abgeschlossene Verträge. Bei bezogenen Verträgen holt „Daten ansehen“ die Daten direkt beim Partner.",
          "Concluded contracts. For received contracts, “View data” fetches the data straight from the partner.",
        )}
      />
      <Werkzeugleiste zaehler={t(`${String(l.gefiltert.length)} von ${String(l.gesamt)}`, `${String(l.gefiltert.length)} of ${String(l.gesamt)}`)}>
        <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("Asset, Partner, Vertrags-ID …", "Asset, partner, contract ID …")} />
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
            { wert: "CONSUMER", text: t("Bezogen", "Received"), titel: t("Verträge über Assets, die du beziehst", "Contracts for assets you receive") },
            { wert: "PROVIDER", text: t("Angeboten", "Provided"), titel: t("Verträge über Assets, die du anbietest", "Contracts for assets you provide") },
          ]}
        />
      </Werkzeugleiste>
      <Zustand
        laedt={daten.laedt && daten.daten === null}
        fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}
        leer={l.gefiltert.length === 0}
        leerText={
          l.gesamt === 0
            ? richtung === "CONSUMER"
              ? t("Noch keine bezogenen Verträge. Verhandle einen im Katalog.", "No received contracts yet. Negotiate one in the catalog.")
              : t("Noch niemand hat einen Vertrag über deine Assets geschlossen.", "Nobody has concluded a contract on your assets yet.")
            : t("Keine Treffer.", "No matches.")
        }
      >
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[940px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>Asset</Kopfzelle>
                <Kopfzelle>{t("Partner", "Partner")}</Kopfzelle>
                <Kopfzelle>{t("Abgeschlossen", "Signed")}</Kopfzelle>
                <Kopfzelle>Transfer</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {l.sichtbar.map((v) => {
                const vid = id(v.vertrag);
                const info = infos[vid];
                const partner = richtung === "CONSUMER" ? liesText(v.vertrag, "providerId") : liesText(v.vertrag, "consumerId");
                const status = transferStatus(info?.transfers, richtung, t);
                const zeit = info?.transfers?.[0]?.["stateTimestamp"] as number | undefined;
                return (
                  <Reihe key={vid}>
                    <Zelle>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Link to={`/vertraege/${encodeURIComponent(vid)}`} className="font-semibold hover:underline">
                          {info?.name ?? (info?.laedt === true ? t("Lädt …", "Loading …") : liesText(v.vertrag, "assetId"))}
                        </Link>
                        <Mono className="text-text-hinweis">{liesText(v.vertrag, "assetId") ?? ""}</Mono>
                      </div>
                    </Zelle>
                    <Zelle titel={t("Partner", "Partner")}>
                      <div className="flex flex-col items-start gap-1">
                        <span title={partner} className="text-[13px] font-semibold">
                          {partnerKurz(partner)}
                        </span>
                        <Etikett>{richtung === "CONSUMER" ? t("Bezogen", "Received") : t("Angeboten", "Provided")}</Etikett>
                      </div>
                    </Zelle>
                    <Zelle titel={t("Abgeschlossen", "Signed")}>
                      <span className="text-[13px] whitespace-nowrap">{datum(lies(v.vertrag, "contractSigningDate") as number, false)}</span>
                    </Zelle>
                    <Zelle titel="Transfer">
                      {info?.laedt !== false ? (
                        <span className="text-[13px] text-text-hinweis">{t("Lädt …", "Loading …")}</span>
                      ) : (
                        <div className="flex flex-col items-start gap-1">
                          <Marke text={status.text} ton={status.ton} titel={status.hinweis} />
                          <span className="text-[12px] text-text-hinweis">
                            {zeit !== undefined && relativ(zeit, sprache)}
                            {(info.transfers?.length ?? 0) > 1 && ` · ${t(`${String(info.transfers?.length)} Transfers`, `${String(info.transfers?.length)} transfers`)}`}
                          </span>
                        </div>
                      )}
                    </Zelle>
                    <Zelle className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {richtung === "CONSUMER" && (
                          <>
                            <Knopf
                              className="h-9 px-3.5 text-[13px]"
                              onClick={() => {
                                setzeFenster({ art: "daten", v });
                              }}
                            >
                              {t("Daten ansehen", "View data")}
                            </Knopf>
                            <Knopf
                              art="rand"
                              className="h-9 px-3.5 text-[13px]"
                              onClick={() => {
                                setzeFenster({ art: "transfer", v });
                              }}
                            >
                              Transfer
                            </Knopf>
                          </>
                        )}
                        <Pfeillink zu={`/vertraege/${encodeURIComponent(vid)}`}>{t("Details", "Details")}</Pfeillink>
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
      {aktiv !== null && (
        <VertragFenster
          fenster={fenster}
          connector={aktiv}
          name={fenster !== null ? infos[id(fenster.v.vertrag)]?.name : undefined}
          aufZu={() => {
            if (fenster !== null) aktualisiereTransfers(id(fenster.v.vertrag));
            setzeFenster(null);
          }}
          aufDaten={(tid) => {
            if (fenster !== null) setzeFenster({ art: "daten", v: fenster.v, tid });
          }}
        />
      )}
    </>
  );
}

function VertragFenster({
  fenster,
  connector,
  name,
  aufZu,
  aufDaten,
}: {
  fenster: { art: "daten" | "transfer"; v: Vertrag; tid?: string } | null;
  connector: ConnectorInfo;
  name: string | undefined;
  aufZu: () => void;
  aufDaten: (tid: string) => void;
}) {
  const t = useT();
  return (
    <Schaufenster
      offen={fenster !== null}
      aufOffen={(o) => {
        if (!o) aufZu();
      }}
      titel={fenster?.art === "transfer" ? t("Transfer starten", "Start transfer") : t("Daten ansehen", "View data")}
      breit
    >
      {fenster !== null &&
        (fenster.art === "daten" ? (
          <DatenAnsehen
            key={fenster.tid ?? "auto"}
            connectorId={connector.id}
            vertrag={kontextFuer(connector, fenster.v, name)}
            {...(fenster.tid !== undefined ? { transferId: fenster.tid } : {})}
          />
        ) : (
          <TransferStarten vertrag={kontextFuer(connector, fenster.v, name)} aufDatenAnsehen={aufDaten} />
        ))}
    </Schaufenster>
  );
}

export function VertragDetail() {
  const t = useT();
  const { id: vid = "" } = useParams();
  const { aktiv } = useConnector();
  const [fenster, setzeFenster] = useState<{ art: "daten" | "transfer"; v: Vertrag; tid?: string } | null>(null);
  const daten = useEdc(
    async (c) => {
      const [vertrag, verhandlung, transfers] = await Promise.all([
        mgmt<JsonObjekt>(c, `contractagreements/${encodeURIComponent(vid)}`),
        mgmt<JsonObjekt>(c, `contractagreements/${encodeURIComponent(vid)}/negotiation`),
        transfersZumVertrag(c, vid),
      ]);
      return { vertrag, verhandlung, transfers };
    },
    [vid],
  );
  const d = daten.daten;
  const richtung: Richtung = liesText(d?.verhandlung, "type") === "PROVIDER" ? "PROVIDER" : "CONSUMER";
  const v: Vertrag | null = d !== null ? { vertrag: d.vertrag, verhandlung: d.verhandlung } : null;

  return (
    <>
      <div className="text-[13px]">
        <Link to="/vertraege" className="text-primaer-dunkel hover:underline">
          ← {t("Verträge", "Contracts")}
        </Link>
      </div>
      <Zustand laedt={daten.laedt && d === null} fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}>
        {d !== null && v !== null && (
          <>
            <Seitenkopf titel={liesText(d.vertrag, "assetId") ?? vid} beschreibung={<Mono>{vid}</Mono>}>
              <JsonKnopf wert={d.vertrag} titel={t("Vertrag", "Contract")} dateiname={`vertrag-${vid}.json`} />
              {richtung === "CONSUMER" && (
                <>
                  <Knopf
                    art="rand"
                    className="h-9 px-3.5 text-[13px]"
                    onClick={() => {
                      setzeFenster({ art: "transfer", v });
                    }}
                  >
                    {t("Transfer starten", "Start transfer")}
                  </Knopf>
                  <Knopf
                    className="h-9 px-3.5 text-[13px]"
                    onClick={() => {
                      setzeFenster({ art: "daten", v });
                    }}
                  >
                    {t("Daten ansehen", "View data")}
                  </Knopf>
                </>
              )}
            </Seitenkopf>
            <div className="grid gap-6 lg:grid-cols-2">
              <Abschnitt titel={t("Vertrag", "Contract")}>
                <Werte
                  eintraege={[
                    [t("Richtung", "Direction"), richtung === "CONSUMER" ? t("Bezogen", "Received") : t("Angeboten", "Provided")],
                    ["Asset", <Mono key="a">{liesText(d.vertrag, "assetId") ?? ""}</Mono>],
                    [t("Anbieter", "Provider"), liesText(d.vertrag, "providerId")],
                    [t("Verbraucher", "Consumer"), liesText(d.vertrag, "consumerId")],
                    [t("Abgeschlossen", "Signed"), datum(lies(d.vertrag, "contractSigningDate") as number)],
                    [t("Partner-Adresse", "Partner address"), <Mono key="p">{liesText(d.verhandlung, "counterPartyAddress") ?? ""}</Mono>],
                    [t("Verhandlung", "Negotiation"), <Link key="n" to={`/verhandlungen/${encodeURIComponent(id(d.verhandlung))}`} className="font-mono text-xs hover:underline">{id(d.verhandlung)}</Link>],
                    ["Agreement ID", liesText(d.vertrag, "agreementId")],
                  ]}
                />
              </Abschnitt>
              <Abschnitt titel={t("Vertragsbedingungen", "Contract terms")}>
                <PolicyLesbar policy={lies(d.vertrag, "policy")} />
              </Abschnitt>
              <Abschnitt titel={t(`Transfers (${String(d.transfers.length)})`, `Transfers (${String(d.transfers.length)})`)} className="lg:col-span-2">
                {d.transfers.length === 0 ? (
                  <span className="text-[13px] text-text-hinweis">{t("Noch keine Transfers zu diesem Vertrag.", "No transfers for this contract yet.")}</span>
                ) : (
                  <ul className="flex flex-col divide-y divide-linie">
                    {d.transfers.map((tp) => (
                      <li key={id(tp)} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <Marke text={liesText(tp, "state") ?? "?"} ton={transferTon(liesText(tp, "state"))} />
                          <Etikett>{liesText(tp, "transferType") ?? ""}</Etikett>
                          <Etikett>{liesText(tp, "type") === "CONSUMER" ? t("Bezogen", "Received") : t("Angeboten", "Provided")}</Etikett>
                          <span className="text-[13px] text-text-hinweis">{datum(tp["stateTimestamp"] as number)}</span>
                        </span>
                        <Pfeillink zu={`/transfers/${encodeURIComponent(id(tp))}`}>{t("Ansehen", "View")}</Pfeillink>
                      </li>
                    ))}
                  </ul>
                )}
              </Abschnitt>
            </div>
          </>
        )}
      </Zustand>
      {aktiv !== null && (
        <VertragFenster
          fenster={fenster}
          connector={aktiv}
          name={undefined}
          aufZu={() => {
            setzeFenster(null);
            daten.neu();
          }}
          aufDaten={(tid) => {
            if (fenster !== null) setzeFenster({ art: "daten", v: fenster.v, tid });
          }}
        />
      )}
    </>
  );
}
