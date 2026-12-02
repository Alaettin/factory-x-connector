import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Feld, Knopf, Kopfzelle, Reihe, Tabellenflaeche, Zelle } from "../bausteine/basis.js";
import { Abschnitt, Etikett, Hinweis, Mono, Werte } from "../bausteine/anzeige.js";
import { Rueckfrage, Schaufenster } from "../bausteine/dialog.js";
import { Auswahl, Feldgruppe, Schalter } from "../bausteine/formular.js";
import { Segmente, Seitenkopf } from "../bausteine/liste.js";
import { Gesundheitspunkt } from "../layout/Rahmen.js";
import { ApiFehler, api, meldeAb } from "../lib/api.js";
import { fehlerText } from "../lib/abruf.js";
import { useConnector, type ConnectorInfo, type Gesundheit } from "../lib/connector.js";
import { partnerKurz } from "../lib/edc.js";
import { useEinstellungen, useT, type Erscheinung } from "../lib/einstellungen.js";
import { useMelde } from "../lib/meldungen.js";

export function Einstellungen({ version }: { version: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { sprache, erscheinung, pruefintervall, setze } = useEinstellungen();
  const { liste, aktiv, waehle, neuLaden } = useConnector();
  const melde = useMelde();
  const [gesund, setzeGesund] = useState<Record<string, Gesundheit | null>>({});
  const [formular, setzeFormular] = useState<ConnectorInfo | "neu" | null>(null);
  const [loeschen, setzeLoeschen] = useState<ConnectorInfo | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);

  useEffect(() => {
    let gilt = true;
    for (const c of liste) {
      api<Gesundheit>(`/api/c/${encodeURIComponent(c.id)}/health`)
        .then((g) => {
          if (gilt) setzeGesund((alt) => ({ ...alt, [c.id]: g }));
        })
        .catch(() => {
          if (gilt) setzeGesund((alt) => ({ ...alt, [c.id]: { gesund: false, status: null, dauerMs: 0, geprueft: new Date().toISOString() } }));
        });
    }
    return () => {
      gilt = false;
    };
  }, [liste]);

  return (
    <>
      <Seitenkopf titel={t("Einstellungen", "Settings")} />

      <Abschnitt
        titel={t("Connectoren", "Connectors")}
        rechts={
          <Knopf
            className="h-9 px-3.5 text-[13px]"
            onClick={() => {
              setzeFormular("neu");
            }}
          >
            + {t("Connector hinzufügen", "Add connector")}
          </Knopf>
        }
      >
        <p className="text-[13px] text-text-hinweis">
          {t(
            "Das Dashboard kann mehrere Connectoren bedienen. Schlüssel liegen nur auf dem Server und werden nie an den Browser gegeben.",
            "The dashboard can operate several connectors. Keys stay on the server and are never sent to the browser.",
          )}
        </p>
        <Tabellenflaeche>
          <table className="w-full border-collapse text-[14px] sm:min-w-[760px]">
            <thead className="max-sm:hidden">
              <tr>
                <Kopfzelle>{t("Name", "Name")}</Kopfzelle>
                <Kopfzelle>{t("Gesundheit", "Health")}</Kopfzelle>
                <Kopfzelle>Management</Kopfzelle>
                <Kopfzelle>{t("Zugang", "Auth")}</Kopfzelle>
                <Kopfzelle />
              </tr>
            </thead>
            <tbody>
              {liste.map((c) => {
                const g = gesund[c.id];
                return (
                  <Reihe key={c.id}>
                    <Zelle>
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2 font-semibold">
                          {c.name}
                          {c.standard && <Etikett>{t("Standard", "Default")}</Etikett>}
                          {aktiv?.id === c.id && <Etikett>{t("Aktiv", "Active")}</Etikett>}
                        </span>
                        {c.did !== undefined && <Mono className="text-text-hinweis">{c.did}</Mono>}
                      </div>
                    </Zelle>
                    <Zelle titel={t("Gesundheit", "Health")}>
                      <span className="flex items-center gap-2 text-[13px]">
                        <Gesundheitspunkt gesund={g === undefined || g === null ? null : g.gesund} />
                        {g === undefined || g === null ? "…" : g.gesund ? `${String(g.dauerMs)} ms` : t("gestört", "unhealthy")}
                      </span>
                    </Zelle>
                    <Zelle titel="Management">
                      <Mono className="text-text-zweit">{c.managementUrl}</Mono>
                    </Zelle>
                    <Zelle titel={t("Zugang", "Auth")}>
                      <span className="text-[13px]">
                        {[c.hatApiToken ? "API-Key" : "", c.hatAuthHeader ? (c.authHeaderName ?? "Header") : ""].filter(Boolean).join(" + ") || t("keiner", "none")}
                      </span>
                    </Zelle>
                    <Zelle className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        {aktiv?.id !== c.id && (
                          <Knopf
                            art="rand"
                            className="h-9 px-3.5 text-[13px]"
                            onClick={() => {
                              waehle(c.id);
                              melde("info", t(`Aktiver Connector: ${c.name}`, `Active connector: ${c.name}`));
                            }}
                          >
                            {t("Verwenden", "Use")}
                          </Knopf>
                        )}
                        {!c.standard && (
                          <>
                            <Knopf
                              art="rand"
                              className="h-9 px-3.5 text-[13px]"
                              onClick={() => {
                                setzeFormular(c);
                              }}
                            >
                              {t("Bearbeiten", "Edit")}
                            </Knopf>
                            <Knopf
                              art="gefahr"
                              className="h-9 px-3.5 text-[13px]"
                              onClick={() => {
                                setzeFehler(null);
                                setzeLoeschen(c);
                              }}
                            >
                              {t("Löschen", "Delete")}
                            </Knopf>
                          </>
                        )}
                      </div>
                    </Zelle>
                  </Reihe>
                );
              })}
            </tbody>
          </table>
        </Tabellenflaeche>
      </Abschnitt>

      <div className="grid gap-6 lg:grid-cols-2">
        <Abschnitt titel={t("Darstellung", "Appearance")}>
          <Feldgruppe label={t("Erscheinung", "Theme")}>
            <Segmente
              label={t("Erscheinung", "Theme")}
              wert={erscheinung}
              aufWert={(w: Erscheinung) => {
                setze({ erscheinung: w });
              }}
              optionen={[
                { wert: "hell", text: t("Hell", "Light") },
                { wert: "dunkel", text: t("Dunkel", "Dark") },
                { wert: "system", text: t("System", "System") },
              ]}
            />
          </Feldgruppe>
          <Feldgruppe label={t("Sprache", "Language")}>
            <Segmente
              label={t("Sprache", "Language")}
              wert={sprache}
              aufWert={(s) => {
                setze({ sprache: s });
              }}
              optionen={[
                { wert: "de", text: "Deutsch" },
                { wert: "en", text: "English" },
              ]}
            />
          </Feldgruppe>
          <Feldgruppe label={t("Gesundheit prüfen alle", "Check health every")} hinweis={t("Gilt für den aktiven Connector in der Kopfzeile.", "Applies to the active connector in the header.")}>
            <Auswahl
              className="sm:max-w-[12rem]"
              value={pruefintervall}
              onChange={(e) => {
                setze({ pruefintervall: Number(e.target.value) });
              }}
            >
              {[10, 30, 60, 120, 300].map((s) => (
                <option key={s} value={s}>
                  {s} s
                </option>
              ))}
            </Auswahl>
          </Feldgruppe>
        </Abschnitt>
        <Abschnitt titel="Info">
          <Werte
            eintraege={[
              ["Dashboard", `Factory-X Connector ${version}`],
              [t("Aktiver Connector", "Active connector"), `${aktiv?.name ?? ""} (${partnerKurz(aktiv?.did)})`],
              [t("Gespeichert im Browser", "Stored in the browser"), t("Sprache, Erscheinung, Prüfintervall, aktiver Connector, zuletzt abgefragte Partner", "Language, theme, check interval, active connector, recently requested partners")],
            ]}
          />
          <div>
            <Knopf
              art="rand"
              onClick={() => {
                void meldeAb().then(() => {
                  void navigate("/");
                  window.location.reload();
                });
              }}
            >
              {t("Abmelden", "Sign out")}
            </Knopf>
          </div>
        </Abschnitt>
      </div>

      <Schaufenster
        offen={formular !== null}
        aufOffen={(o) => {
          if (!o) setzeFormular(null);
        }}
        titel={formular === "neu" ? t("Connector hinzufügen", "Add connector") : t("Connector bearbeiten", "Edit connector")}
        breit
      >
        {formular !== null && (
          <ConnectorFormular
            vorlage={formular === "neu" ? null : formular}
            aufGespeichert={(c) => {
              void neuLaden();
              setzeFormular(null);
              melde("erfolg", t(`Connector „${c.name}“ gespeichert.`, `Connector “${c.name}” saved.`));
            }}
          />
        )}
      </Schaufenster>

      <Rueckfrage
        offen={loeschen !== null}
        aufOffen={(o) => {
          if (!o) setzeLoeschen(null);
        }}
        titel={t("Connector entfernen?", "Remove connector?")}
        bestaetigenText={t("Entfernen", "Remove")}
        art="gefahr"
        laeuft={laeuft}
        fehler={fehler}
        aufBestaetigen={() => {
          if (loeschen === null) return;
          setzeLaeuft(true);
          api(`/api/connectoren/${encodeURIComponent(loeschen.id)}`, { method: "DELETE" })
            .then(() => {
              melde("erfolg", t(`„${loeschen.name}“ entfernt.`, `“${loeschen.name}” removed.`));
              setzeLoeschen(null);
              void neuLaden();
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
          {t("Der Eintrag", "The entry")} <strong>{loeschen?.name}</strong>{" "}
          {t("wird aus dem Dashboard entfernt. Der Connector selbst bleibt unberührt.", "is removed from the dashboard. The connector itself is not touched.")}
        </p>
      </Rueckfrage>
    </>
  );
}

const FELDER: { k: string; de: string; en: string; pflicht?: boolean; ph?: string; vorgabe?: string }[] = [
  { k: "name", de: "Name", en: "Name", pflicht: true },
  { k: "managementUrl", de: "Management-URL", en: "Management URL", pflicht: true, ph: "https://…/management" },
  { k: "managementApiVersion", de: "Management-API-Version", en: "Management API version", vorgabe: "v3" },
  { k: "defaultUrl", de: "Default-URL", en: "Default URL", pflicht: true, ph: "https://…/api" },
  { k: "protocolUrl", de: "Protokoll-URL (DSP)", en: "Protocol URL (DSP)", pflicht: true, ph: "https://…/api/v1/dsp/2025-1" },
  { k: "protocolVersion", de: "Protokollversion", en: "Protocol version", vorgabe: "dataspace-protocol-http:2025-1" },
];

function ConnectorFormular({ vorlage, aufGespeichert }: { vorlage: ConnectorInfo | null; aufGespeichert: (c: ConnectorInfo) => void }) {
  const t = useT();
  const [werte, setzeWerte] = useState<Record<string, string>>(() => {
    const w: Record<string, string> = {};
    for (const f of FELDER) w[f.k] = String((vorlage as unknown as Record<string, unknown> | null)?.[f.k] ?? f.vorgabe ?? "");
    for (const k of ["did", "authHeaderName", "federatedCatalogUrl", "identityUrl", "identityApiVersion", "presentationUrl"]) {
      w[k] = String((vorlage as unknown as Record<string, unknown> | null)?.[k] ?? "");
    }
    if (w["identityApiVersion"] === "") w["identityApiVersion"] = "v1beta";
    w["apiToken"] = "";
    w["authHeaderValue"] = "";
    return w;
  });
  const [federiert, setzeFederiert] = useState(vorlage?.federatedCatalogUrl !== undefined);
  const [identitaet, setzeIdentitaet] = useState(vorlage?.did !== undefined && vorlage.identityUrl !== undefined);
  const [eigenerHeader, setzeEigenerHeader] = useState(vorlage?.authHeaderName !== undefined);
  const [entferneToken, setzeEntferneToken] = useState(false);
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [feldfehler, setzeFeldfehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);

  const feld = (k: string, label: string, opt: { pflicht?: boolean; ph?: string; typ?: string; hinweis?: string } = {}) => (
    <Feldgruppe key={k} label={label} pflicht={opt.pflicht === true} fehler={feldfehler === k ? t("Bitte prüfen", "Please check") : null} hinweis={opt.hinweis}>
      <Feld
        name={k}
        type={opt.typ ?? "text"}
        autoComplete="off"
        placeholder={opt.ph}
        value={werte[k] ?? ""}
        onChange={(e) => {
          setzeWerte({ ...werte, [k]: e.target.value });
        }}
      />
    </Feldgruppe>
  );

  async function speichern() {
    const koerper: Record<string, unknown> = {
      ...werte,
      federatedCatalogUrl: federiert ? werte["federatedCatalogUrl"] : "",
      identityUrl: identitaet ? werte["identityUrl"] : "",
      presentationUrl: identitaet ? werte["presentationUrl"] : "",
      identityApiVersion: identitaet ? werte["identityApiVersion"] : "",
      authHeaderName: eigenerHeader ? werte["authHeaderName"] : "",
      authHeaderValue: eigenerHeader ? werte["authHeaderValue"] : "",
      entferneApiToken: entferneToken,
      entferneAuthHeader: vorlage !== null && !eigenerHeader && vorlage.hatAuthHeader,
    };
    setzeLaeuft(true);
    setzeFehler(null);
    setzeFeldfehler(null);
    try {
      const c = vorlage === null
        ? await api<ConnectorInfo>("/api/connectoren", { method: "POST", body: JSON.stringify(koerper) })
        : await api<ConnectorInfo>(`/api/connectoren/${encodeURIComponent(vorlage.id)}`, { method: "PUT", body: JSON.stringify(koerper) });
      aufGespeichert(c);
    } catch (e) {
      if (e instanceof ApiFehler) {
        const feldName = (e.details as Record<string, unknown> | undefined)?.["feld"];
        if (typeof feldName === "string") setzeFeldfehler(feldName);
        setzeFehler(
          e.code === "connector-ungesund"
            ? t("Der Connector meldet sich nicht gesund (Default-URL + /check/health). Bitte URLs prüfen.", "The connector does not report healthy (default URL + /check/health). Please check the URLs.")
            : e.code === "name-doppelt"
              ? t("Diesen Namen gibt es schon.", "This name already exists.")
              : fehlerText(e),
        );
      } else setzeFehler(fehlerText(e as Error));
    } finally {
      setzeLaeuft(false);
    }
  }

  return (
    <form
      className="flex min-h-0 flex-col gap-5 overflow-y-auto"
      onSubmit={(e) => {
        e.preventDefault();
        void speichern();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">{FELDER.map((f) => feld(f.k, t(f.de, f.en), { pflicht: f.pflicht ?? false, ...(f.ph !== undefined ? { ph: f.ph } : {}) }))}</div>
      <div className="flex flex-col gap-3 border-t border-linie pt-4">
        {feld("apiToken", t("API-Key (X-Api-Key)", "API key (X-Api-Key)"), {
          typ: "password",
          hinweis: vorlage?.hatApiToken === true ? t("Gesetzt. Leer lassen = unverändert.", "Set. Leave empty = unchanged.") : t("Optional", "Optional"),
        })}
        {vorlage?.hatApiToken === true && (
          <Schalter an={entferneToken} aufAn={setzeEntferneToken}>
            {t("Gespeicherten API-Key entfernen", "Remove stored API key")}
          </Schalter>
        )}
        <Schalter an={eigenerHeader} aufAn={setzeEigenerHeader}>
          {t("Eigene Auth-Kopfzeile", "Custom auth header")}
        </Schalter>
        {eigenerHeader && (
          <div className="grid gap-4 sm:grid-cols-2">
            {feld("authHeaderName", t("Name der Kopfzeile", "Header name"), { ph: "Authorization" })}
            {feld("authHeaderValue", t("Wert", "Value"), { typ: "password", hinweis: vorlage?.hatAuthHeader === true ? t("Leer = unverändert", "Empty = unchanged") : "" })}
          </div>
        )}
        <Schalter an={federiert} aufAn={setzeFederiert}>
          Federated Catalog
        </Schalter>
        {federiert && feld("federatedCatalogUrl", "Federated Catalog API", { pflicht: true, ph: "https://…" })}
        <Schalter an={identitaet} aufAn={setzeIdentitaet}>
          Identity Hub
        </Schalter>
        {identitaet && (
          <div className="grid gap-4 sm:grid-cols-2">
            {feld("did", "DID", { pflicht: true, ph: "did:web:…" })}
            {feld("identityUrl", "Identity URL", { pflicht: true, ph: "https://…" })}
            {feld("identityApiVersion", "Identity API Version")}
            {feld("presentationUrl", "Presentation URL", { ph: "https://…" })}
          </div>
        )}
        {!identitaet && feld("did", t("DID (für den Katalogabruf durch andere)", "DID (for catalog requests by others)"), { ph: "did:web:…" })}
      </div>
      {fehler !== null && <Hinweis ton="fehler">{fehler}</Hinweis>}
      <div className="flex justify-end gap-3">
        <Knopf type="submit" disabled={laeuft}>
          {laeuft ? t("Prüft und speichert …", "Checking and saving …") : t("Prüfen und speichern", "Check and save")}
        </Knopf>
      </div>
    </form>
  );
}
