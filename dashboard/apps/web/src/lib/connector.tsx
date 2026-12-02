import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "./api.js";
import { useEinstellungen } from "./einstellungen.js";

/** So liefert der Server einen Connector aus, ohne Schluessel. */
export interface ConnectorInfo {
  id: string;
  name: string;
  standard: boolean;
  managementUrl: string;
  managementApiVersion: string;
  defaultUrl: string;
  protocolUrl: string;
  protocolVersion: string;
  did?: string;
  authHeaderName?: string;
  federatedCatalogUrl?: string;
  identityUrl?: string;
  identityApiVersion?: string;
  presentationUrl?: string;
  hatApiToken: boolean;
  hatAuthHeader: boolean;
}

export interface Gesundheit {
  gesund: boolean;
  status: number | null;
  dauerMs: number;
  geprueft: string;
  meldung?: string;
}

interface ConnectorKontext {
  liste: ConnectorInfo[];
  aktiv: ConnectorInfo | null;
  waehle: (id: string) => void;
  neuLaden: () => Promise<void>;
  gesundheit: Gesundheit | null;
  pruefeJetzt: () => void;
  /**
   * Zaehlt bei jedem Wechsel hoch. Seiten haengen ihn an ihre Abrufe, damit nach dem
   * Wechsel nichts vom vorigen Connector stehen bleibt.
   */
  stand: number;
}

const SCHLUESSEL = "fx-connector";
const Kontext = createContext<ConnectorKontext | null>(null);

function leseGewaehlt(): string {
  try {
    return window.localStorage.getItem(SCHLUESSEL) ?? "standard";
  } catch {
    return "standard";
  }
}

export function ConnectorAnbieter({ children }: { children: ReactNode }) {
  const { pruefintervall } = useEinstellungen();
  const [liste, setzeListe] = useState<ConnectorInfo[]>([]);
  const [gewaehlt, setzeGewaehlt] = useState(leseGewaehlt);
  const [gesundheit, setzeGesundheit] = useState<Gesundheit | null>(null);
  const [stand, setzeStand] = useState(0);
  const [pruefzaehler, setzePruefzaehler] = useState(0);

  const neuLaden = useCallback(async () => {
    setzeListe(await api<ConnectorInfo[]>("/api/connectoren"));
  }, []);

  useEffect(() => {
    void neuLaden();
  }, [neuLaden]);

  // Ein geloeschter oder unbekannter Connector faellt auf den Standard zurueck.
  const aktiv = liste.find((c) => c.id === gewaehlt) ?? liste.find((c) => c.standard) ?? null;

  useEffect(() => {
    if (aktiv === null) return;
    let gilt = true;
    const pruefe = () => {
      api<Gesundheit>(`/api/c/${aktiv.id}/health`)
        .then((g) => {
          if (gilt) setzeGesundheit(g);
        })
        .catch(() => {
          if (gilt) {
            setzeGesundheit({ gesund: false, status: null, dauerMs: 0, geprueft: new Date().toISOString() });
          }
        });
    };
    pruefe();
    const t = setInterval(pruefe, pruefintervall * 1000);
    return () => {
      gilt = false;
      clearInterval(t);
    };
  }, [aktiv?.id, pruefintervall, pruefzaehler]); // eslint-disable-line react-hooks/exhaustive-deps

  const wert = useMemo<ConnectorKontext>(
    () => ({
      liste,
      aktiv,
      waehle: (id) => {
        try {
          window.localStorage.setItem(SCHLUESSEL, id);
        } catch {
          // absichtlich still
        }
        setzeGewaehlt(id);
        setzeGesundheit(null);
        setzeStand((s) => s + 1);
      },
      neuLaden,
      gesundheit,
      pruefeJetzt: () => {
        setzePruefzaehler((z) => z + 1);
      },
      stand,
    }),
    [liste, aktiv, neuLaden, gesundheit, stand],
  );

  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>;
}

export function useConnector(): ConnectorKontext {
  const k = useContext(Kontext);
  if (k === null) throw new Error("ConnectorAnbieter fehlt");
  return k;
}
