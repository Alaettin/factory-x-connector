import { Link } from "react-router";
import { Knopf, Monowert, knopfKlassen } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Marke, Mono, Pfeillink, Werte, Zahlkachel } from "../bausteine/anzeige.js";
import { Seitenkopf } from "../bausteine/liste.js";
import { Gesundheitspunkt } from "../layout/Rahmen.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { useConnector } from "../lib/connector.js";
import { id, liesText, liste, partnerKurz, type JsonObjekt } from "../lib/edc.js";
import { useEinstellungen, useT } from "../lib/einstellungen.js";
import { VERHANDLUNG_LAEUFT, datum, relativ, transferTon, verhandlungTon } from "../lib/format.js";
import { richtungText } from "./Verhandlungen.js";

export function Uebersicht() {
  const t = useT();
  const { sprache } = useEinstellungen();
  const { aktiv, gesundheit, pruefeJetzt } = useConnector();

  const daten = useEdc(async (c) => {
    const [assets, policies, cds, verhandlungen, transfers] = await Promise.all([
      liste(c, "assets"),
      liste(c, "policydefinitions"),
      liste(c, "contractdefinitions"),
      liste(c, "contractnegotiations", [], { feld: "createdAt", richtung: "DESC" }),
      liste(c, "transferprocesses", [], { feld: "stateTimestamp", richtung: "DESC" }),
    ]);
    return { assets, policies, cds, verhandlungen, transfers };
  });
  const d = daten.daten;
  const fertig = (typ: string) => (d?.verhandlungen ?? []).filter((n) => liesText(n, "state") === "FINALIZED" && liesText(n, "type") === typ).length;
  const laufend = (d?.verhandlungen ?? []).filter((n) => VERHANDLUNG_LAEUFT.includes(liesText(n, "state") ?? "")).length;
  const aktivTransfers = (d?.transfers ?? []).filter((x) => liesText(x, "state") === "STARTED").length;
  const zahl = (n: number | undefined) => (d === null ? "…" : String(n ?? 0));

  return (
    <>
      <Seitenkopf
        titel={t("Übersicht", "Overview")}
        beschreibung={t(
          "Zustand des Connectors, was er anbietet und was zuletzt passiert ist.",
          "Connector status, what it offers and what happened recently.",
        )}
      >
        <Link to="/katalog" className={knopfKlassen("primaer")}>
          {t("Katalog abfragen", "Request catalog")}
        </Link>
        <Link to="/assets/neu" className={knopfKlassen("rand")}>
          + Asset
        </Link>
      </Seitenkopf>

      {gesundheit !== null && !gesundheit.gesund && (
        <Hinweis ton="fehler">
          {t("Der Connector antwortet nicht gesund.", "The connector does not report healthy.")} {gesundheit.meldung ?? (gesundheit.status !== null ? `HTTP ${String(gesundheit.status)}` : "")}
        </Hinweis>
      )}
      {daten.fehler !== null && <Hinweis ton="fehler">{fehlerText(daten.fehler)}</Hinweis>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Abschnitt titel={t("Identität", "Identity")}>
          {aktiv !== null && (
            <Werte
              eintraege={[
                [t("Name", "Name"), <span key="n" className="font-semibold">{aktiv.name}{aktiv.standard && <span className="ml-2"><Etikett>{t("Standard", "Default")}</Etikett></span>}</span>],
                ["DID", aktiv.did !== undefined ? <Monowert key="d" wert={aktiv.did} /> : undefined],
                [t("DSP-Adresse", "DSP address"), <Monowert key="p" wert={aktiv.protocolUrl} />],
                [t("Protokoll", "Protocol"), aktiv.protocolVersion],
                ["Management API", <Mono key="m">{`${aktiv.managementUrl} (${aktiv.managementApiVersion})`}</Mono>],
              ]}
            />
          )}
          <p className="text-[13px] text-text-hinweis">
            {t("DID und DSP-Adresse braucht ein Partner, um unseren Katalog abzufragen.", "A partner needs the DID and DSP address to request our catalog.")}
          </p>
        </Abschnitt>
        <Abschnitt
          titel={t("Verbindung", "Connection")}
          rechts={
            <Knopf art="rand" className="h-8 px-3 text-[12px]" onClick={pruefeJetzt}>
              {t("Jetzt prüfen", "Check now")}
            </Knopf>
          }
        >
          <div className="flex items-center gap-3">
            <Gesundheitspunkt gesund={gesundheit === null ? null : gesundheit.gesund} />
            <span className="text-xl font-bold">
              {gesundheit === null ? t("Wird geprüft …", "Checking …") : gesundheit.gesund ? t("Gesund", "Healthy") : t("Gestört", "Unhealthy")}
            </span>
          </div>
          {gesundheit !== null && (
            <Werte
              eintraege={[
                [t("Zuletzt geprüft", "Last check"), `${datum(gesundheit.geprueft)} (${relativ(Date.parse(gesundheit.geprueft), sprache)})`],
                [t("Antwortzeit", "Response time"), `${String(gesundheit.dauerMs)} ms`],
                ["HTTP", gesundheit.status !== null ? String(gesundheit.status) : "–"],
              ]}
            />
          )}
        </Abschnitt>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Zahlkachel zahl={zahl(d?.assets.length)} text="Assets" zu="/assets" />
        <Zahlkachel zahl={zahl(d?.policies.length)} text="Policies" zu="/policies" />
        <Zahlkachel zahl={zahl(d?.cds.length)} text="Contract Def." zu="/contract-definitions" />
        <Zahlkachel
          zahl={zahl(fertig("CONSUMER") + fertig("PROVIDER"))}
          text={t("Verträge", "Contracts")}
          unter={t(`${String(fertig("CONSUMER"))} bezogen · ${String(fertig("PROVIDER"))} angeboten`, `${String(fertig("CONSUMER"))} received · ${String(fertig("PROVIDER"))} provided`)}
          zu="/vertraege"
        />
        <Zahlkachel zahl={zahl(laufend)} text={t("Laufende Verh.", "Running neg.")} zu="/verhandlungen" />
        <Zahlkachel zahl={zahl(aktivTransfers)} text={t("Aktive Transfers", "Active transfers")} zu="/transfers?richtung=alle" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Abschnitt titel={t("Letzte Verhandlungen", "Recent negotiations")} rechts={<Pfeillink zu="/verhandlungen">{t("Alle", "All")}</Pfeillink>}>
          <Ereignisliste
            eintraege={(d?.verhandlungen ?? []).slice(0, 5)}
            leer={t("Noch keine Verhandlungen.", "No negotiations yet.")}
            zeile={(n) => (
              <>
                <span className="flex min-w-0 flex-col">
                  <Link to={`/verhandlungen/${encodeURIComponent(id(n))}`} className="truncate font-mono text-[12px] font-semibold hover:underline">
                    {liesText(n, "assetId")}
                  </Link>
                  <span className="text-[12px] text-text-hinweis">
                    {richtungText(liesText(n, "type"), t)} · {partnerKurz(liesText(n, "counterPartyId"))} · {relativ(n["createdAt"] as number, sprache)}
                  </span>
                </span>
                <Marke text={liesText(n, "state") ?? "?"} ton={verhandlungTon(liesText(n, "state"))} />
              </>
            )}
          />
        </Abschnitt>
        <Abschnitt titel={t("Letzte Transfers", "Recent transfers")} rechts={<Pfeillink zu="/transfers?richtung=alle">{t("Alle", "All")}</Pfeillink>}>
          <Ereignisliste
            eintraege={(d?.transfers ?? []).slice(0, 5)}
            leer={t("Noch keine Transfers.", "No transfers yet.")}
            zeile={(x) => (
              <>
                <span className="flex min-w-0 flex-col">
                  <Link to={`/transfers/${encodeURIComponent(id(x))}`} className="truncate font-mono text-[12px] font-semibold hover:underline">
                    {liesText(x, "assetId")}
                  </Link>
                  <span className="text-[12px] text-text-hinweis">
                    {liesText(x, "transferType")} · {richtungText(liesText(x, "type"), t)} · {relativ(x["stateTimestamp"] as number, sprache)}
                  </span>
                </span>
                <Marke text={liesText(x, "state") ?? "?"} ton={transferTon(liesText(x, "state"))} />
              </>
            )}
          />
        </Abschnitt>
      </div>
    </>
  );
}

function Ereignisliste({ eintraege, zeile, leer }: { eintraege: JsonObjekt[]; zeile: (e: JsonObjekt) => React.ReactNode; leer: string }) {
  if (eintraege.length === 0) return <span className="text-[13px] text-text-hinweis">{leer}</span>;
  return (
    <ul className="flex flex-col divide-y divide-linie">
      {eintraege.map((e) => (
        <li key={id(e)} className="flex items-center justify-between gap-3 py-2.5">
          {zeile(e)}
        </li>
      ))}
    </ul>
  );
}
