import { useEffect, useRef, useState } from "react";
import { alsFehler, fehlerText } from "../lib/abruf.js";
import { liesText, type JsonObjekt } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { groesse } from "../lib/format.js";
import { PULL, holeDaten, holeTransfer, starteTransfer, transferarten, transfersZumVertrag, warteAufStart, type Daten } from "../lib/transfer.js";
import { Feld, Knopf } from "./basis.js";
import { Hinweis, Marke, Mono } from "./anzeige.js";
import { DatenadresseFormular, bereinigeAdresse, pruefeAdresse, type Adresse } from "./datenadresse.js";
import { Auswahl, Feldgruppe } from "./formular.js";
import { JsonAnsicht, herunterladen } from "./json.js";
import { Schrittleiste } from "./schritte.js";

export interface VertragKontext {
  connectorId: string;
  vertragId: string;
  assetId: string;
  assetName?: string;
  /** DSP-Adresse des Anbieters, aus der Verhandlung. */
  adresse: string;
  anbieter: string;
  protokoll: string;
}

function dateiendung(typ: string): string {
  if (typ.includes("json")) return ".json";
  if (typ.includes("xml")) return ".xml";
  if (typ.includes("csv")) return ".csv";
  if (typ.includes("pdf")) return ".pdf";
  if (typ.startsWith("text/")) return ".txt";
  return "";
}

/**
 * Daten eines bezogenen Vertrags ansehen.
 *
 * Nutzt einen offenen Pull-Transfer oder startet einen, wartet bis STARTED und holt die
 * Daten ueber den eigenen Server (EDR mit Selbsterneuerung). Mit `transferId` wird genau
 * dieser Transfer gelesen, ohne zu suchen oder zu starten.
 */
export function DatenAnsehen({
  connectorId,
  vertrag,
  transferId,
  aufTransferGestartet,
}: {
  connectorId: string;
  vertrag?: VertragKontext;
  transferId?: string;
  aufTransferGestartet?: () => void;
}) {
  const t = useT();
  const [schritt, setzeSchritt] = useState("");
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [daten, setzeDaten] = useState<Daten | null>(null);
  const [tid, setzeTid] = useState<string | undefined>(transferId);
  const [dateiname, setzeDateiname] = useState("");
  const [lauf, setzeLauf] = useState(0);
  const zu = useRef(false);

  useEffect(() => {
    zu.current = false;
    let gilt = true;
    const neuerTransfer = lauf > 0;
    void (async () => {
      setzeFehler(null);
      setzeDaten(null);
      try {
        let ziel = neuerTransfer ? undefined : transferId;
        const cid = connectorId;
        if (ziel === undefined && vertrag !== undefined) {
          if (!neuerTransfer) {
            setzeSchritt(t("Sucht einen offenen Transfer …", "Looking for an open transfer …"));
            const offen = (await transfersZumVertrag(cid, vertrag.vertragId, "CONSUMER")).find(
              (x) => liesText(x, "state") === "STARTED" && liesText(x, "transferType") === PULL,
            );
            ziel = offen !== undefined ? String(offen["@id"]) : undefined;
          }
          if (ziel === undefined) {
            setzeSchritt(t("Startet einen Transfer …", "Starting a transfer …"));
            ziel = await starteTransfer({ ...vertrag, connectorId: cid, art: PULL });
            aufTransferGestartet?.();
            setzeSchritt(t("Wartet, bis der Partner den Transfer öffnet …", "Waiting for the partner to open the transfer …"));
            await warteAufStart(cid, ziel, 45, () => zu.current);
          }
        }
        if (ziel === undefined) throw new Error(t("Kein Transfer gefunden.", "No transfer found."));
        if (!gilt) return;
        setzeTid(ziel);
        setzeSchritt(t("Holt die Daten beim Partner …", "Fetching data from the partner …"));
        const d = await holeDaten(cid, ziel);
        if (!gilt) return;
        setzeDaten(d);
        setzeDateiname(`${(vertrag?.assetId ?? ziel).replace(/[^\w.-]+/g, "_")}${dateiendung(d.typ)}`);
      } catch (e) {
        if (gilt) setzeFehler(fehlerText(alsFehler(e)));
      } finally {
        if (gilt) setzeSchritt("");
      }
    })();
    return () => {
      gilt = false;
      zu.current = true;
    };
    // Die Props aendern sich nicht, solange das Fenster offen ist; `lauf` startet neu.
  }, [lauf]); // eslint-disable-line react-hooks/exhaustive-deps

  const json = (() => {
    if (daten === null) return undefined;
    try {
      return JSON.parse(daten.text) as unknown;
    } catch {
      return undefined;
    }
  })();

  return (
    <div className="flex min-h-0 flex-col gap-4">
      {vertrag !== undefined && (
        <div className="flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{vertrag.assetName ?? vertrag.assetId}</span>
          <Mono className="text-text-hinweis">{vertrag.assetId}</Mono>
        </div>
      )}
      {schritt !== "" && (
        <div className="flex items-center gap-3 text-[14px]" role="status">
          <span className="size-4 animate-spin rounded-full border-2 border-primaer border-t-transparent" aria-hidden="true" />
          {schritt}
        </div>
      )}
      {fehler !== null && (
        <>
          <Hinweis ton="fehler">
            <strong>{t("Daten konnten nicht geholt werden.", "Could not fetch the data.")}</strong> {fehler}
          </Hinweis>
          {vertrag !== undefined && (
            <div>
              <Knopf
                art="rand"
                onClick={() => {
                  setzeLauf((l) => l + 1);
                }}
              >
                {t("Mit neuem Transfer erneut versuchen", "Try again with a new transfer")}
              </Knopf>
            </div>
          )}
        </>
      )}
      {daten !== null && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <span className="text-[13px] text-text-hinweis">
              {groesse(daten.bytes)} · {daten.typ || "?"} · {(daten.dauerMs / 1000).toFixed(1)} s
            </span>
            <div className="flex flex-wrap items-end gap-2">
              <Feldgruppe label={t("Dateiname", "File name")}>
                <Feld
                  className="h-9 w-56 font-mono text-[12px]"
                  value={dateiname}
                  onChange={(e) => {
                    setzeDateiname(e.target.value);
                  }}
                />
              </Feldgruppe>
              <Knopf
                className="h-9 px-3.5 text-[13px]"
                onClick={() => {
                  herunterladen(daten.text, dateiname || "daten", daten.typ || "application/octet-stream");
                }}
              >
                {t("Herunterladen", "Download")}
              </Knopf>
              {vertrag !== undefined && (
                <Knopf
                  art="rand"
                  className="h-9 px-3.5 text-[13px]"
                  title={t("Neuen Transfer starten und erneut holen", "Start a new transfer and fetch again")}
                  onClick={() => {
                    setzeLauf((l) => l + 1);
                  }}
                >
                  {t("Neu holen", "Fetch again")}
                </Knopf>
              )}
            </div>
          </div>
          {dateiendung(daten.typ) === "" && dateiname.indexOf(".") < 0 && (
            <Hinweis ton="warnung">{t("Für diesen Inhaltstyp kenne ich keine Dateiendung. Bitte beim Speichern ergänzen.", "No known file extension for this content type. Please add one when saving.")}</Hinweis>
          )}
          {json !== undefined ? (
            <JsonAnsicht wert={json} dateiname={dateiname || "daten.json"} hoehe="max-h-[55vh]" />
          ) : (
            <pre className="max-h-[55vh] overflow-auto border border-linie bg-flaeche-zwei p-4 font-mono text-[12px] whitespace-pre-wrap">{daten.text}</pre>
          )}
          {daten.endpunkt !== "" && <span className="text-[11px] text-text-hinweis">{t("Quelle", "Source")}: <Mono>{daten.endpunkt}</Mono></span>}
        </>
      )}
      {tid !== undefined && <span className="text-[11px] text-text-hinweis">Transfer <Mono>{tid}</Mono></span>}
    </div>
  );
}

const PUSH_SCHRITTE = ["INITIAL", "PROVISIONED", "REQUESTED", "STARTED", "COMPLETED"];
const PULL_SCHRITTE = ["INITIAL", "PROVISIONED", "REQUESTED", "STARTED"];
const ZWISCHEN: Record<string, string> = { PROVISIONING: "INITIAL", REQUESTING: "PROVISIONED", STARTING: "REQUESTED", COMPLETING: "STARTED" };

/**
 * Einen Transfer mit frei gewaehlter Art starten, wie im alten Transfer-Dialog: Arten aus
 * dem Datensatz des Anbieters, bei Push ein Ziel, dann der Fortschritt.
 */
export function TransferStarten({ vertrag, aufDatenAnsehen, aufGestartet }: { vertrag: VertragKontext; aufDatenAnsehen: (tid: string) => void; aufGestartet?: () => void }) {
  const t = useT();
  const [arten, setzeArten] = useState<string[] | null>(null);
  const [ladefehler, setzeLadefehler] = useState<string | null>(null);
  const [art, setzeArt] = useState("");
  const [ziel, setzeZiel] = useState<Adresse>({});
  const [feldfehler, setzeFeldfehler] = useState<Record<string, string>>({});
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);
  const [transfer, setzeTransfer] = useState<JsonObjekt | null>(null);

  useEffect(() => {
    transferarten(vertrag.connectorId, vertrag.assetId, vertrag.adresse, vertrag.anbieter, vertrag.protokoll)
      .then(({ arten: a }) => {
        setzeArten(a);
        setzeArt(a.includes(PULL) ? PULL : (a[0] ?? ""));
      })
      .catch((e: unknown) => {
        setzeLadefehler(fehlerText(alsFehler(e)));
        setzeArten([]);
      });
    // Einzelwerte statt `vertrag`: der Kontext kommt bei jeder Darstellung als neues Objekt,
    // und eine neue Abfrage setzte die Wahl des Nutzers jedes Mal auf PULL zurueck.
  }, [vertrag.connectorId, vertrag.vertragId, vertrag.assetId, vertrag.adresse, vertrag.anbieter, vertrag.protokoll]); // eslint-disable-line react-hooks/exhaustive-deps

  const istPush = art.split("-")[1]?.toUpperCase().includes("PUSH") === true;
  const zielTyp = art.split("-")[0] ?? "";
  const zustand = liesText(transfer, "state");
  const ende = ["COMPLETED", "TERMINATED", "SUSPENDED", "DEPROVISIONED"].includes(zustand ?? "") || (!istPush && zustand === "STARTED");

  useEffect(() => {
    if (transfer === null || ende) return;
    const timer = setTimeout(() => {
      holeTransfer(vertrag.connectorId, String(transfer["@id"]))
        .then(setzeTransfer)
        .catch((e: unknown) => {
          setzeFehler(fehlerText(alsFehler(e)));
        });
    }, 800);
    return () => {
      clearTimeout(timer);
    };
  }, [transfer, ende, vertrag.connectorId]);

  async function starten() {
    let zielAdresse: JsonObjekt | undefined;
    if (istPush) {
      const f = pruefeAdresse({ ...ziel, type: ziel["type"] ?? zielTyp }, t);
      setzeFeldfehler(f);
      if (Object.keys(f).length > 0) return;
      zielAdresse = bereinigeAdresse({ ...ziel, type: ziel["type"] ?? zielTyp });
    }
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      const tid = await starteTransfer({ ...vertrag, art, ...(zielAdresse !== undefined ? { ziel: zielAdresse } : {}) });
      setzeTransfer({ "@id": tid, state: "INITIAL" });
      aufGestartet?.();
    } catch (e) {
      setzeFehler(fehlerText(alsFehler(e)));
    } finally {
      setzeLaeuft(false);
    }
  }

  const abgebrochen = ["TERMINATED", "SUSPENDED", "DEPROVISIONED"].includes(zustand ?? "");

  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{vertrag.assetName ?? vertrag.assetId}</span>
        <Mono className="text-text-hinweis">{vertrag.vertragId}</Mono>
      </div>
      {arten === null && <p className="text-[13px] text-text-hinweis">{t("Fragt die Transferarten beim Anbieter ab …", "Asking the provider for transfer types …")}</p>}
      {ladefehler !== null && <Hinweis ton="fehler">{ladefehler}</Hinweis>}
      {arten !== null && arten.length === 0 && ladefehler === null && (
        <Hinweis ton="warnung">{t("Der Anbieter nennt keine Transferarten für dieses Asset.", "The provider lists no transfer types for this asset.")}</Hinweis>
      )}
      {transfer === null && arten !== null && arten.length > 0 && (
        <>
          <Feldgruppe label={t("Transferart des Anbieters", "Transfer type offered by the provider")} pflicht>
            <Auswahl
              value={art}
              onChange={(e) => {
                setzeArt(e.target.value);
                setzeZiel({});
              }}
            >
              {arten.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </Auswahl>
          </Feldgruppe>
          {istPush && (
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">{t("Ziel-Datenadresse", "Destination data address")}</span>
              <DatenadresseFormular wert={{ type: zielTyp, ...ziel }} aufWert={setzeZiel} typen={[zielTyp]} fehler={feldfehler} />
            </div>
          )}
          {!istPush && (
            <p className="text-[13px] text-text-hinweis">
              {t("Pull: der Anbieter öffnet einen Zugang, die Daten holt man danach mit „Daten ansehen“.", "Pull: the provider opens access, the data is fetched afterwards with “View data”.")}
            </p>
          )}
          <div className="flex justify-end">
            <Knopf disabled={laeuft || art === ""} onClick={() => void starten()}>
              {laeuft ? t("Startet …", "Starting …") : t("Transfer starten", "Start transfer")}
            </Knopf>
          </div>
        </>
      )}
      {transfer !== null && (
        <div className="flex flex-col gap-4">
          <Schrittleiste
            schritte={istPush ? PUSH_SCHRITTE : PULL_SCHRITTE}
            aktuell={ZWISCHEN[zustand ?? ""] ?? zustand}
            abgebrochen={abgebrochen}
            beschriftung={istPush ? undefined : { STARTED: "READY" }}
          />
          <span className="flex items-center gap-2 text-[13px]">
            <Marke text={zustand ?? "…"} ton={abgebrochen ? "fehler" : ende ? "erfolg" : "warnung"} />
            <Mono className="text-text-hinweis">{String(transfer["@id"])}</Mono>
          </span>
          {abgebrochen && (
            <>
              <Hinweis ton="fehler">{liesText(transfer, "errorDetail") ?? t("Der Transfer wurde beendet.", "The transfer was ended.")}</Hinweis>
              <JsonAnsicht wert={transfer} hoehe="max-h-64" dateiname="transfer.json" />
            </>
          )}
          {!istPush && zustand === "STARTED" && (
            <div>
              <Knopf
                onClick={() => {
                  aufDatenAnsehen(String(transfer["@id"]));
                }}
              >
                {t("Daten ansehen", "View data")}
              </Knopf>
            </div>
          )}
          {istPush && zustand === "COMPLETED" && <Hinweis ton="erfolg">{t("Die Daten wurden an das Ziel übertragen.", "The data was pushed to the destination.")}</Hinweis>}
        </div>
      )}
      {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
    </div>
  );
}
