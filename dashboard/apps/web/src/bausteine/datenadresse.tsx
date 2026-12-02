import { useState } from "react";
import { useT } from "../lib/einstellungen.js";
import { Feld } from "./basis.js";
import { Auswahl, Feldgruppe, Schalter, SchluesselWerte, objektAusPaaren, paareAusObjekt } from "./formular.js";
import { Hinweis } from "./anzeige.js";

/**
 * Datenadresse fuer Assets (Quelle) und Push-Transfers (Ziel).
 *
 * Felder und Pflichtangaben wie im alten Dashboard (`common/data-address`): HttpData mit
 * Proxy-Schaltern, AmazonS3 mit mehreren Objekten und Klartext-Zugangsdaten, AzureStorage
 * mit mehreren Blobs, jeder andere Typ als freie Schluessel-Wert-Paare.
 */

export type Adresse = Record<string, unknown>;

const URL_MUSTER = /^https?:\/\/.+$/;

const HTTP_FELDER = ["method", "baseUrl", "path", "authKey", "authCode", "secretName"] as const;
const HTTP_PROXY = ["proxyMethod", "proxyPath", "proxyBody", "proxyQueryParams"] as const;
const S3_FELDER = ["region", "bucketName", "objectName", "endpointOverride", "keyName"] as const;
const S3_MEHRERE = ["folderName", "objectPrefix"] as const;
const S3_ZUGANG = ["accessKeyId", "secretAccessKey"] as const;
const AZ_FELDER = ["account", "container", "blobName", "keyName"] as const;

/** Pflichtfelder pruefen. Liefert je Feld eine Meldung. */
export function pruefeAdresse(a: Adresse, t: (de: string, en: string) => string): Record<string, string> {
  const f: Record<string, string> = {};
  const leer = (k: string) => typeof a[k] !== "string" || (a[k] as string).trim() === "";
  const pflicht = t("Pflichtfeld", "Required");
  if (leer("type")) f["type"] = pflicht;
  if (a["type"] === "HttpData") {
    if (leer("baseUrl")) f["baseUrl"] = pflicht;
    else if (!URL_MUSTER.test(a["baseUrl"] as string)) f["baseUrl"] = t("Muss mit http:// oder https:// beginnen", "Must start with http:// or https://");
  }
  if (a["type"] === "AmazonS3") {
    if (leer("region")) f["region"] = pflicht;
    if (leer("bucketName")) f["bucketName"] = pflicht;
    if (leer("objectName") && leer("folderName") && leer("objectPrefix")) f["objectName"] = pflicht;
  }
  if (a["type"] === "AzureStorage") {
    if (leer("account")) f["account"] = pflicht;
    if (leer("container")) f["container"] = pflicht;
    if (leer("blobName") && leer("blobPrefix")) f["blobName"] = pflicht;
  }
  return f;
}

/** Leere Felder fallen weg, damit der Connector keine leeren Werte speichert. */
export function bereinigeAdresse(a: Adresse): Adresse {
  return Object.fromEntries(
    Object.entries(a).filter(([, w]) => !(w === undefined || w === null || (typeof w === "string" && w.trim() === ""))),
  );
}

export function DatenadresseFormular({
  wert,
  aufWert,
  typen,
  fehler,
}: {
  wert: Adresse;
  aufWert: (a: Adresse) => void;
  typen: string[];
  fehler: Record<string, string>;
}) {
  const t = useT();
  const typ = typeof wert["type"] === "string" ? (wert["type"] as string) : "";
  const s = (k: string) => (typeof wert[k] === "string" ? (wert[k] as string) : wert[k] === undefined ? "" : JSON.stringify(wert[k]));
  const setze = (k: string, v: string) => {
    aufWert({ ...wert, [k]: v });
  };
  const [proxy, setzeProxy] = useState(HTTP_PROXY.some((k) => s(k) !== ""));
  const [mehrereS3, setzeMehrereS3] = useState(S3_MEHRERE.some((k) => s(k) !== ""));
  const [klartext, setzeKlartext] = useState(S3_ZUGANG.some((k) => s(k) !== ""));
  const [mehrereBlobs, setzeMehrereBlobs] = useState(s("blobPrefix") !== "");
  /*
   * Eigene Zeilen fuer Typen ohne Formular. Aus `wert` abgeleitet verschwaende eine neue,
   * noch leere Zeile sofort wieder: leere Schluessel fallen beim Zusammenbauen weg.
   */
  const [freiePaare, setzeFreiePaare] = useState(() =>
    paareAusObjekt(Object.fromEntries(Object.entries(wert).filter(([k]) => k !== "type"))),
  );

  const beschriftung: Record<string, [string, string, string?, string?]> = {
    method: ["Methode", "Method"],
    baseUrl: ["Basis-URL", "Base URL", "https://…", "https://…"],
    path: ["Pfad", "Path"],
    authKey: ["Auth-Kopfzeile", "Auth Key", "z. B. Authorization", "e.g. Authorization"],
    authCode: ["Auth-Wert", "Auth Code"],
    secretName: ["Secret-Name (Vault)", "Secret Name (Vault)"],
    proxyMethod: ["Methode durchreichen", "Proxy Method", "true/false", "true/false"],
    proxyPath: ["Pfad durchreichen", "Proxy Path", "true/false", "true/false"],
    proxyBody: ["Body durchreichen", "Proxy Body", "true/false", "true/false"],
    proxyQueryParams: ["Query-Parameter durchreichen", "Proxy Query Params", "true/false", "true/false"],
    region: ["Region", "Region", "z. B. eu-central-1", "e.g. eu-central-1"],
    bucketName: ["Bucket", "Bucket"],
    objectName: ["Objektpfad", "Object Path", "some/path/object.bin", "some/path/object.bin"],
    endpointOverride: ["Endpunkt überschreiben", "Endpoint Override"],
    keyName: ["Schlüsselname (Vault)", "Key Name (Vault)"],
    folderName: ["Ordnername", "Folder Name"],
    objectPrefix: ["Objekt-Präfix", "Object Prefix"],
    accessKeyId: ["Access Key ID", "Access Key ID"],
    secretAccessKey: ["Secret Access Key", "Secret Access Key"],
    account: ["Account", "Account"],
    container: ["Container", "Container"],
    blobName: ["Blob-Pfad", "Blob Path", "some/path/blob.bin", "some/path/blob.bin"],
    blobPrefix: ["Blob-Präfix", "Blob Prefix"],
  };

  const pflichtig = new Set(["baseUrl", "region", "bucketName", "objectName", "account", "container", "blobName"]);
  if (mehrereS3) pflichtig.delete("objectName");
  if (mehrereBlobs) {
    pflichtig.delete("blobName");
    pflichtig.add("blobPrefix");
  }
  const geheim = new Set(["authCode", "secretAccessKey"]);

  const feld = (k: string) => {
    const [de, en, phDe, phEn] = beschriftung[k] ?? [k, k];
    return (
      <Feldgruppe key={k} label={t(de, en)} pflicht={pflichtig.has(k)} fehler={fehler[k]}>
        <Feld
          name={k}
          type={geheim.has(k) ? "password" : "text"}
          autoComplete="off"
          value={s(k)}
          placeholder={phDe !== undefined ? t(phDe, phEn ?? phDe) : undefined}
          onChange={(e) => {
            setze(k, e.target.value);
          }}
        />
      </Feldgruppe>
    );
  };

  const bekannt = ["HttpData", "AmazonS3", "AzureStorage"].includes(typ);

  return (
    <div className="flex flex-col gap-4">
      <Feldgruppe
        label={t("Typ", "Type")}
        pflicht
        fehler={fehler["type"]}
        hinweis={t("Die Liste kommt aus den Data Planes des Connectors.", "The list comes from the connector's data planes.")}
      >
        <Auswahl
          name="type"
          value={typ}
          onChange={(e) => {
            setzeFreiePaare([]);
            aufWert({ type: e.target.value });
          }}
        >
          <option value="">{t("Bitte wählen", "Please choose")}</option>
          {Array.from(new Set([...typen, ...(typ !== "" ? [typ] : [])])).map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </Auswahl>
      </Feldgruppe>

      {typ === "HttpData" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Feldgruppe label={t("Methode", "Method")}>
            <Auswahl
              name="method"
              value={s("method") === "" ? "GET" : s("method")}
              onChange={(e) => {
                setze("method", e.target.value);
              }}
            >
              {["GET", "POST", "PUT"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Auswahl>
          </Feldgruppe>
          {HTTP_FELDER.filter((k) => k !== "method").map(feld)}
          <div className="sm:col-span-2">
            <Schalter
              an={proxy}
              aufAn={(an) => {
                setzeProxy(an);
                if (!an) aufWert(Object.fromEntries(Object.entries(wert).filter(([k]) => !(HTTP_PROXY as readonly string[]).includes(k))));
              }}
              hinweis={t(
                "Der Verbraucher darf Methode, Pfad, Body oder Query beim Abruf mitgeben.",
                "The consumer may pass method, path, body or query when fetching.",
              )}
            >
              Proxy
            </Schalter>
          </div>
          {proxy && HTTP_PROXY.map(feld)}
        </div>
      )}

      {typ === "AmazonS3" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {S3_FELDER.map(feld)}
          <div className="flex flex-col gap-3 sm:col-span-2">
            <Schalter
              an={mehrereS3}
              aufAn={(an) => {
                setzeMehrereS3(an);
              }}
              hinweis={t(
                "Mehrere Objekte über Ordnername und/oder Präfix auswählen; der Objektpfad wird dann optional.",
                "Select several objects by folder name and/or prefix; the object path becomes optional.",
              )}
            >
              {t("Mehrere Objekte", "Multiple Objects")}
            </Schalter>
            <Schalter
              an={klartext}
              aufAn={(an) => {
                setzeKlartext(an);
              }}
              hinweis={t("Statt eines Vault-Schlüssels.", "Instead of a vault key.")}
            >
              {t("Zugangsdaten im Klartext", "Plain Text Credentials")}
            </Schalter>
          </div>
          {mehrereS3 && S3_MEHRERE.map(feld)}
          {klartext && S3_ZUGANG.map(feld)}
        </div>
      )}

      {typ === "AzureStorage" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {AZ_FELDER.map(feld)}
          <div className="sm:col-span-2">
            <Schalter
              an={mehrereBlobs}
              aufAn={(an) => {
                setzeMehrereBlobs(an);
              }}
            >
              {t("Mehrere Blobs", "Multiple Blobs")}
            </Schalter>
          </div>
          {mehrereBlobs && feld("blobPrefix")}
        </div>
      )}

      {typ !== "" && !bekannt && (
        <>
          <Hinweis ton="warnung">
            {t(
              `Für den Typ ${typ} gibt es kein eigenes Formular. Die Eigenschaften bitte als Schlüssel und Wert eintragen.`,
              `There is no dedicated form for type ${typ}. Please enter the properties as key and value.`,
            )}
          </Hinweis>
          <SchluesselWerte
            paare={freiePaare}
            aufPaare={(p) => {
              setzeFreiePaare(p);
              aufWert({ type: typ, ...objektAusPaaren(p) });
            }}
          />
        </>
      )}
    </div>
  );
}
