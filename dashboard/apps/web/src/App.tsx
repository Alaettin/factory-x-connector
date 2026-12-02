import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ApiFehler, api } from "./lib/api.js";
import { ConnectorAnbieter } from "./lib/connector.js";
import { EinstellungenAnbieter } from "./lib/einstellungen.js";
import { MeldungenAnbieter } from "./lib/meldungen.js";
import { Rahmen } from "./layout/Rahmen.js";
import { Anmeldung } from "./seiten/Anmeldung.js";
import { Uebersicht } from "./seiten/Uebersicht.js";
import { Katalog } from "./seiten/Katalog.js";
import { AssetDetail, AssetFormular, Assets } from "./seiten/Assets.js";
import { Policies, PolicyDetail, PolicyFormular } from "./seiten/Policies.js";
import {
  ContractDefinitionDetail,
  ContractDefinitionFormular,
  ContractDefinitions,
} from "./seiten/ContractDefinitions.js";
import { VerhandlungDetail, Verhandlungen } from "./seiten/Verhandlungen.js";
import { VertragDetail, Vertraege } from "./seiten/Vertraege.js";
import { TransferDetail, Transfers } from "./seiten/Transfers.js";
import { Einstellungen } from "./seiten/Einstellungen.js";

interface Ich {
  name: string;
  version: string;
}

export function App() {
  return (
    <EinstellungenAnbieter>
      <MeldungenAnbieter>
        <BrowserRouter>
          <Sitzung />
        </BrowserRouter>
      </MeldungenAnbieter>
    </EinstellungenAnbieter>
  );
}

/** Fragt beim Start die Sitzung ab; ohne Sitzung gibt es nur die Anmeldung. */
function Sitzung() {
  const [ich, setzeIch] = useState<Ich | null | undefined>(undefined);

  const pruefe = useCallback(() => {
    api<Ich>("/api/auth/ich")
      .then(setzeIch)
      .catch((e: unknown) => {
        // 401 heisst "nicht angemeldet"; jeder andere Fehler fuehrt ebenfalls zur Anmeldung,
        // die dann beim Absenden "Keine Verbindung" meldet.
        if (!(e instanceof ApiFehler) || e.status !== 401) console.warn(e);
        setzeIch(null);
      });
  }, []);

  useEffect(() => {
    pruefe();
  }, [pruefe]);

  if (ich === undefined) return null;
  if (ich === null) return <Anmeldung aufAngemeldet={pruefe} />;

  return (
    <ConnectorAnbieter>
      <Routes>
        <Route
          element={
            <Rahmen
              name={ich.name}
              aufAbmelden={() => {
                setzeIch(null);
              }}
            />
          }
        >
          <Route index element={<Uebersicht />} />
          <Route path="katalog" element={<Katalog />} />
          <Route path="assets" element={<Assets />} />
          <Route path="assets/neu" element={<AssetFormular />} />
          <Route path="assets/:id" element={<AssetDetail />} />
          <Route path="assets/:id/bearbeiten" element={<AssetFormular />} />
          <Route path="policies" element={<Policies />} />
          <Route path="policies/neu" element={<PolicyFormular />} />
          <Route path="policies/:id" element={<PolicyDetail />} />
          <Route path="policies/:id/bearbeiten" element={<PolicyFormular />} />
          <Route path="contract-definitions" element={<ContractDefinitions />} />
          <Route path="contract-definitions/neu" element={<ContractDefinitionFormular />} />
          <Route path="contract-definitions/:id" element={<ContractDefinitionDetail />} />
          <Route path="contract-definitions/:id/bearbeiten" element={<ContractDefinitionFormular />} />
          <Route path="verhandlungen" element={<Verhandlungen />} />
          <Route path="verhandlungen/:id" element={<VerhandlungDetail />} />
          <Route path="vertraege" element={<Vertraege />} />
          <Route path="vertraege/:id" element={<VertragDetail />} />
          <Route path="transfers" element={<Transfers />} />
          <Route path="transfers/:id" element={<TransferDetail />} />
          <Route path="einstellungen" element={<Einstellungen version={ich.version} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ConnectorAnbieter>
  );
}
