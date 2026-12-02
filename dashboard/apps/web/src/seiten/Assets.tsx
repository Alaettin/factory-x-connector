import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Feld, Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle, Zustand, knopfKlassen } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Mono, Pfeillink, Werte } from "../bausteine/anzeige.js";
import { DatenadresseFormular, bereinigeAdresse, pruefeAdresse, type Adresse } from "../bausteine/datenadresse.js";
import { Rueckfrage } from "../bausteine/dialog.js";
import { Feldgruppe, SchluesselWerte, objektAusPaaren, paareAusObjekt, type Paar } from "../bausteine/formular.js";
import { JsonKnopf } from "../bausteine/json.js";
import { Fusszeile, Seitenkopf, Suchfeld, Werkzeugleiste, useListe } from "../bausteine/liste.js";
import { fehlerText, useEdc } from "../lib/abruf.js";
import { bietetAn } from "../lib/auswahl.js";
import { useConnector } from "../lib/connector.js";
import { KONTEXT, entferne, id, lies, liesText, liste, mgmt, partnerKurz, post, put, type JsonObjekt } from "../lib/edc.js";
import { useT } from "../lib/einstellungen.js";
import { datum } from "../lib/format.js";
import { useMelde } from "../lib/meldungen.js";

/** Die Quelle einer Datenadresse in einer Zeile. */
export function quelle(a: unknown): string {
  const basis = liesText(a, "baseUrl");
  if (basis !== undefined) return basis;
  const s3 = [liesText(a, "bucketName"), liesText(a, "objectName") ?? liesText(a, "objectPrefix")].filter(Boolean);
  if (s3.length > 0) return `s3://${s3.join("/")}`;
  const azure = [liesText(a, "account"), liesText(a, "container"), liesText(a, "blobName") ?? liesText(a, "blobPrefix")].filter(Boolean);
  return azure.join("/");
}

const GEHEIM = ["authCode", "secretAccessKey", "accessKeyId", "authorization"];

export function Assets() {
  const t = useT();
  const daten = useEdc(async (c) => {
    const [assets, cds] = await Promise.all([liste(c, "assets"), liste(c, "contractdefinitions")]);
    return { assets, cds };
  });
  const passt = useCallback(
    (a: JsonObjekt, s: string) =>
      [id(a), liesText(a["properties"], "name"), liesText(a["dataAddress"], "type"), liesText(a["properties"], "contenttype"), quelle(a["dataAddress"])]
        .filter((x): x is string => typeof x === "string")
        .some((x) => x.toLowerCase().includes(s)),
    [],
  );
  const l = useListe(daten.daten?.assets ?? [], passt);

  return (
    <>
      <Seitenkopf
        titel="Assets"
        beschreibung={t(
          "Datenquellen, die dieser Connector anbieten kann. Angeboten werden sie erst über eine Contract Definition.",
          "Data sources this connector can offer. They are offered only through a contract definition.",
        )}
      >
        <Link to="/assets/neu" className={knopfKlassen("primaer")}>
          + {t("Asset anlegen", "Create asset")}
        </Link>
      </Seitenkopf>
      <Werkzeugleiste zaehler={t(`${String(l.gefiltert.length)} von ${String(l.gesamt)}`, `${String(l.gefiltert.length)} of ${String(l.gesamt)}`)}>
        <Suchfeld wert={l.suche} aufWert={l.setzeSuche} platzhalter={t("ID, Name, Typ, Quelle …", "ID, name, type, source …")} />
      </Werkzeugleiste>
      <Zustand
        laedt={daten.laedt && daten.daten === null}
        fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}
        leer={l.gefiltert.length === 0}
        leerText={l.gesamt === 0 ? t("Noch keine Assets. Lege das erste an.", "No assets yet. Create the first one.") : t("Keine Treffer.", "No matches.")}
      >
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[860px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>{t("Asset", "Asset")}</Kopfzelle>
                <Kopfzelle>{t("Typ", "Type")}</Kopfzelle>
                <Kopfzelle>{t("Quelle", "Source")}</Kopfzelle>
                <Kopfzelle>{t("Angeboten", "Offered")}</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {l.sichtbar.map((a) => {
                const aid = id(a);
                const cds = (daten.daten?.cds ?? []).filter((cd) => bietetAn(cd, aid) === true);
                return (
                  <Reihe key={aid}>
                    <Zelle>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Link to={`/assets/${encodeURIComponent(aid)}`} className="font-semibold hover:underline">
                          {liesText(a["properties"], "name") ?? aid}
                        </Link>
                        <Mono className="text-text-hinweis">{aid}</Mono>
                        {liesText(a["properties"], "description") !== undefined && (
                          <span className="text-[13px] text-text-zweit">{liesText(a["properties"], "description")}</span>
                        )}
                      </div>
                    </Zelle>
                    <Zelle titel={t("Typ", "Type")}>
                      <div className="flex flex-col items-start gap-1">
                        <Etikett>{liesText(a["dataAddress"], "type") ?? "?"}</Etikett>
                        <span className="text-[12px] text-text-hinweis">{liesText(a["properties"], "contenttype")}</span>
                      </div>
                    </Zelle>
                    <Zelle titel={t("Quelle", "Source")}>
                      <Mono className="text-text-zweit">{quelle(a["dataAddress"])}</Mono>
                    </Zelle>
                    <Zelle titel={t("Angeboten", "Offered")}>
                      {cds.length === 0 ? (
                        <span className="text-[13px] text-warnung">{t("nicht angeboten", "not offered")}</span>
                      ) : (
                        <span className="text-[13px]">
                          {cds.length === 1 ? id(cds[0]) : t(`${String(cds.length)} Definitionen`, `${String(cds.length)} definitions`)}
                        </span>
                      )}
                    </Zelle>
                    <Zelle className="text-right">
                      <Pfeillink zu={`/assets/${encodeURIComponent(aid)}`}>{t("Ansehen", "View")}</Pfeillink>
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

export function AssetDetail() {
  const t = useT();
  const { id: assetId = "" } = useParams();
  const navigate = useNavigate();
  const melde = useMelde();
  const { aktiv } = useConnector();
  const [loeschen, setzeLoeschen] = useState(false);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);

  const daten = useEdc(
    async (c) => {
      const [asset, cds, vertraege] = await Promise.all([
        mgmt<JsonObjekt>(c, `assets/${encodeURIComponent(assetId)}`),
        liste(c, "contractdefinitions"),
        liste(c, "contractagreements", [{ operandLeft: "assetId", operator: "=", operandRight: assetId }]),
      ]);
      return { asset, cds: cds.filter((cd) => bietetAn(cd, assetId) !== false), vertraege };
    },
    [assetId],
  );

  const a = daten.daten?.asset;
  const props = (a?.["properties"] ?? {}) as JsonObjekt;
  const privat = (a?.["privateProperties"] ?? {}) as JsonObjekt;
  const adresse = (a?.["dataAddress"] ?? {}) as JsonObjekt;

  return (
    <>
      <div className="text-[13px]">
        <Link to="/assets" className="text-primaer-dunkel hover:underline">
          ← Assets
        </Link>
      </div>
      <Zustand laedt={daten.laedt && daten.daten === null} fehler={daten.fehler === null ? null : { message: fehlerText(daten.fehler) }}>
        {a !== undefined && (
          <>
            <Seitenkopf titel={liesText(props, "name") ?? assetId} beschreibung={liesText(props, "description")}>
              <JsonKnopf wert={a} titel={`Asset ${assetId}`} dateiname={`asset-${assetId}.json`} />
              <Link to={`/assets/${encodeURIComponent(assetId)}/bearbeiten`} className={knopfKlassen("rand", "h-9 px-3.5 text-[13px]")}>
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

            {daten.daten?.cds.length === 0 && (
              <Hinweis ton="warnung">
                {t(
                  "Keine Contract Definition bietet dieses Asset an. Partner sehen es deshalb nicht im Katalog.",
                  "No contract definition offers this asset. Partners therefore do not see it in the catalog.",
                )}{" "}
                <Link to="/contract-definitions/neu" className="font-semibold underline">
                  {t("Contract Definition anlegen", "Create contract definition")}
                </Link>
              </Hinweis>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <Abschnitt titel={t("Allgemein", "General")}>
                <Werte
                  eintraege={[
                    ["ID", <Mono key="i">{assetId}</Mono>],
                    [t("Name", "Name"), liesText(props, "name")],
                    [t("Beschreibung", "Description"), liesText(props, "description")],
                    ["Content-Type", liesText(props, "contenttype")],
                    [t("Angelegt", "Created"), datum(a["createdAt"] as number | undefined)],
                  ]}
                />
              </Abschnitt>
              <Abschnitt titel={t("Datenadresse", "Data address")}>
                <Werte
                  eintraege={Object.entries(adresse)
                    .filter(([k]) => k !== "@type")
                    .map(([k, w]) => [k, GEHEIM.includes(k) ? "••••••" : <Mono key={k}>{typeof w === "string" ? w : JSON.stringify(w)}</Mono>])}
                />
              </Abschnitt>
              <Abschnitt titel={t("Eigenschaften", "Properties")}>
                <Werte eintraege={Object.entries(props).map(([k, w]) => [k, <Mono key={k}>{typeof w === "string" ? w : JSON.stringify(w)}</Mono>])} />
              </Abschnitt>
              <Abschnitt titel={t("Private Eigenschaften", "Private properties")}>
                {Object.keys(privat).length === 0 ? (
                  <span className="text-[13px] text-text-hinweis">{t("Keine", "None")}</span>
                ) : (
                  <Werte eintraege={Object.entries(privat).map(([k, w]) => [k, <Mono key={k}>{typeof w === "string" ? w : JSON.stringify(w)}</Mono>])} />
                )}
              </Abschnitt>
              <Abschnitt titel={t("Angeboten über", "Offered through")}>
                {(daten.daten?.cds ?? []).length === 0 ? (
                  <span className="text-[13px] text-text-hinweis">{t("Keine Contract Definition", "No contract definition")}</span>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {(daten.daten?.cds ?? []).map((cd) => (
                      <li key={id(cd)} className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                        <Link to={`/contract-definitions/${encodeURIComponent(id(cd))}`} className="font-semibold hover:underline">
                          {id(cd)}
                        </Link>
                        <span className="text-[12px] text-text-hinweis">
                          Access: {liesText(cd, "accessPolicyId")} · Contract: {liesText(cd, "contractPolicyId")}
                          {bietetAn(cd, assetId) === null && ` · ${t("Auswahl nicht eindeutig prüfbar", "selector not checkable")}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Abschnitt>
              <Abschnitt titel={t("Verträge darauf", "Contracts on it")}>
                {(daten.daten?.vertraege ?? []).length === 0 ? (
                  <span className="text-[13px] text-text-hinweis">{t("Noch keine Verträge", "No contracts yet")}</span>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {(daten.daten?.vertraege ?? []).map((v) => (
                      <li key={id(v)} className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                        <Link to={`/vertraege/${encodeURIComponent(id(v))}`} className="font-mono text-xs hover:underline">
                          {id(v)}
                        </Link>
                        <span className="text-[12px] text-text-hinweis">
                          {t("Verbraucher", "Consumer")} {partnerKurz(liesText(v, "consumerId"))} · {datum(lies(v, "contractSigningDate") as number, false)}
                        </span>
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
        titel={t("Asset löschen?", "Delete asset?")}
        bestaetigenText={t("Löschen", "Delete")}
        art="gefahr"
        laeuft={laeuft}
        fehler={fehler}
        aufBestaetigen={() => {
          if (aktiv === null) return;
          setzeLaeuft(true);
          setzeFehler(null);
          entferne(aktiv.id, `assets/${encodeURIComponent(assetId)}`)
            .then(() => {
              melde("erfolg", t(`Asset „${assetId}“ gelöscht.`, `Asset “${assetId}” deleted.`));
              void navigate("/assets");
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
          {t("Das Asset", "The asset")} <code className="font-mono">{assetId}</code>{" "}
          {t(
            "wird aus dem Connector entfernt. Bestehende Verträge bleiben, neue Angebote dafür gibt es nicht mehr.",
            "will be removed from the connector. Existing contracts remain, no new offers will be made.",
          )}
        </p>
      </Rueckfrage>
    </>
  );
}

const STANDARD_EIGENSCHAFTEN = ["name", "contenttype", "id", "description", "edc:name", "edc:contenttype", "edc:id", "edc:description"];

export function AssetFormular() {
  const t = useT();
  const { id: bearbeitenId } = useParams();
  const navigate = useNavigate();
  const melde = useMelde();
  const { aktiv } = useConnector();
  const bearbeiten = bearbeitenId !== undefined;

  const vorlage = useEdc(
    async (c) => {
      const [asset, ebenen] = await Promise.all([
        bearbeiten ? mgmt<JsonObjekt>(c, `assets/${encodeURIComponent(bearbeitenId)}`) : Promise.resolve(null),
        mgmt<JsonObjekt[]>(c, "dataplanes").catch(() => [] as JsonObjekt[]),
      ]);
      const typen = Array.from(new Set(ebenen.flatMap((e) => (Array.isArray(e["allowedSourceTypes"]) ? (e["allowedSourceTypes"] as string[]) : [])))).sort();
      return { asset, typen: typen.length > 0 ? typen : ["HttpData"] };
    },
    [bearbeitenId],
  );

  if (vorlage.laedt || vorlage.daten === null) {
    return <Zustand laedt={vorlage.laedt} fehler={vorlage.fehler === null ? null : { message: fehlerText(vorlage.fehler) }}>{null}</Zustand>;
  }
  return (
    <AssetFormularInhalt
      key={bearbeitenId ?? "neu"}
      asset={vorlage.daten.asset}
      typen={vorlage.daten.typen}
      aufGespeichert={(neueId) => {
        melde(
          "erfolg",
          bearbeiten ? t(`Asset „${neueId}“ aktualisiert.`, `Asset “${neueId}” updated.`) : t(`Asset „${neueId}“ angelegt.`, `Asset “${neueId}” created.`),
        );
        void navigate(`/assets/${encodeURIComponent(neueId)}`);
      }}
      connectorId={aktiv?.id ?? ""}
    />
  );
}

function AssetFormularInhalt({
  asset,
  typen,
  aufGespeichert,
  connectorId,
}: {
  asset: JsonObjekt | null;
  typen: string[];
  aufGespeichert: (id: string) => void;
  connectorId: string;
}) {
  const t = useT();
  const bearbeiten = asset !== null;
  const props = (asset?.["properties"] ?? {}) as JsonObjekt;
  const [assetId, setzeAssetId] = useState(asset !== null ? id(asset) : "");
  const [name, setzeName] = useState(liesText(props, "name") ?? "");
  const [beschreibung, setzeBeschreibung] = useState(liesText(props, "description") ?? "");
  const [inhaltstyp, setzeInhaltstyp] = useState(liesText(props, "contenttype") ?? "");
  const [adresse, setzeAdresse] = useState<Adresse>(() => {
    const a = { ...((asset?.["dataAddress"] ?? { type: typen.includes("HttpData") ? "HttpData" : "" }) as JsonObjekt) };
    delete a["@type"];
    return a;
  });
  const [eigenschaften, setzeEigenschaften] = useState<Paar[]>(paareAusObjekt(props, STANDARD_EIGENSCHAFTEN));
  const [privat, setzePrivat] = useState<Paar[]>(paareAusObjekt(asset?.["privateProperties"] as JsonObjekt | undefined));
  const [feldfehler, setzeFeldfehler] = useState<Record<string, string>>({});
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);

  async function speichern() {
    const f = pruefeAdresse(adresse, t);
    setzeFeldfehler(f);
    if (Object.keys(f).length > 0) {
      setzeFehler(t("Bitte die markierten Felder ausfüllen.", "Please fill in the marked fields."));
      return;
    }
    const zielId = assetId.trim() !== "" ? assetId.trim() : crypto.randomUUID();
    const da = bereinigeAdresse(adresse);
    // Wie im alten Dashboard: HttpData bekommt einen Namen, AzureStorage-PUSH braucht ihn.
    if (da["type"] === "HttpData" && da["name"] === undefined) da["name"] = `edc-dashboard-${crypto.randomUUID()}`;
    const koerper = {
      "@context": KONTEXT,
      "@type": "Asset",
      "@id": zielId,
      properties: {
        ...objektAusPaaren(eigenschaften),
        ...(name.trim() !== "" ? { name: name.trim() } : {}),
        ...(beschreibung.trim() !== "" ? { description: beschreibung.trim() } : {}),
        ...(inhaltstyp.trim() !== "" ? { contenttype: inhaltstyp.trim() } : {}),
      },
      privateProperties: objektAusPaaren(privat),
      dataAddress: { "@type": "DataAddress", ...da },
    };
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      if (bearbeiten) await put(connectorId, "assets", koerper);
      else await post(connectorId, "assets", koerper);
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
        <Link to={bearbeiten ? `/assets/${encodeURIComponent(assetId)}` : "/assets"} className="text-primaer-dunkel hover:underline">
          ← {t("Zurück", "Back")}
        </Link>
      </div>
      <Seitenkopf titel={bearbeiten ? t("Asset bearbeiten", "Edit asset") : t("Asset anlegen", "Create asset")} />
      <Abschnitt titel={t("Allgemein", "General")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Feldgruppe label="ID" hinweis={bearbeiten ? t("Die ID lässt sich nicht ändern.", "The ID cannot be changed.") : t("Leer lassen für eine zufällige UUID.", "Leave empty for a random UUID.")}>
            <Feld
              name="id"
              value={assetId}
              readOnly={bearbeiten}
              className="font-mono read-only:bg-flaeche-zwei"
              onChange={(e) => {
                setzeAssetId(e.target.value);
              }}
            />
          </Feldgruppe>
          <Feldgruppe label={t("Name", "Name")}>
            <Feld
              name="name"
              value={name}
              onChange={(e) => {
                setzeName(e.target.value);
              }}
            />
          </Feldgruppe>
          <Feldgruppe label="Content-Type" hinweis="z. B. application/json">
            <Feld
              name="contenttype"
              list="inhaltstypen"
              value={inhaltstyp}
              onChange={(e) => {
                setzeInhaltstyp(e.target.value);
              }}
            />
          </Feldgruppe>
          <Feldgruppe label={t("Beschreibung", "Description")}>
            <Feld
              name="description"
              value={beschreibung}
              onChange={(e) => {
                setzeBeschreibung(e.target.value);
              }}
            />
          </Feldgruppe>
        </div>
        <datalist id="inhaltstypen">
          {["application/json", "application/xml", "text/csv", "text/plain", "application/pdf", "application/octet-stream"].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </Abschnitt>
      <Abschnitt titel={t("Datenadresse", "Data address")}>
        <DatenadresseFormular wert={adresse} aufWert={setzeAdresse} typen={typen} fehler={feldfehler} />
      </Abschnitt>
      <Abschnitt titel={t("Weitere Eigenschaften", "More properties")}>
        <p className="text-[13px] text-text-hinweis">
          {t("Sichtbar für Partner im Katalog. Werte werden als Text, Zahl, true/false oder JSON erkannt.", "Visible to partners in the catalog. Values are read as text, number, true/false or JSON.")}
        </p>
        <SchluesselWerte paare={eigenschaften} aufPaare={setzeEigenschaften} />
      </Abschnitt>
      <Abschnitt titel={t("Private Eigenschaften", "Private properties")}>
        <p className="text-[13px] text-text-hinweis">{t("Nur im eigenen Connector, nie im Katalog.", "Only inside this connector, never in the catalog.")}</p>
        <SchluesselWerte paare={privat} aufPaare={setzePrivat} />
      </Abschnitt>
      {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
      <div className="flex flex-wrap justify-end gap-3">
        <Link to={bearbeiten ? `/assets/${encodeURIComponent(assetId)}` : "/assets"} className={knopfKlassen("rand")}>
          {t("Abbrechen", "Cancel")}
        </Link>
        <Knopf type="submit" disabled={laeuft}>
          {laeuft ? t("Speichert …", "Saving …") : bearbeiten ? t("Asset speichern", "Update asset") : t("Asset anlegen", "Create asset")}
        </Knopf>
      </div>
    </form>
  );
}
