import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { DropdownMenu } from "radix-ui";
import { meldeAb } from "../lib/api.js";
import { useConnector } from "../lib/connector.js";
import { useEinstellungen, useT } from "../lib/einstellungen.js";
import { relativ } from "../lib/format.js";
import { Knopf, cn } from "../bausteine/basis.js";
import axon from "../assets/axon-logo.svg";

/**
 * Kopfzeile und Inhaltsspalte nach der NAMUR-App (`layout/Rahmen.tsx`).
 *
 * Ab `lg` die Reiterzeile mit „Mehr“, darunter ein Menue hinter drei Strichen. Beide Formen
 * kommen aus derselben Liste, damit keine einen Punkt verliert.
 */

interface Reiter {
  pfad: string;
  de: string;
  en: string;
  genau?: boolean;
}

const HAUPT: Reiter[] = [
  { pfad: "/", de: "Übersicht", en: "Overview", genau: true },
  { pfad: "/katalog", de: "Katalog", en: "Catalog" },
  { pfad: "/assets", de: "Assets", en: "Assets" },
  { pfad: "/policies", de: "Policies", en: "Policies" },
  { pfad: "/contract-definitions", de: "Contract Definitions", en: "Contract Definitions" },
  { pfad: "/verhandlungen", de: "Verhandlungen", en: "Negotiations" },
  { pfad: "/vertraege", de: "Verträge", en: "Contracts" },
  { pfad: "/transfers", de: "Transfers", en: "Transfers" },
];
const MEHR: Reiter[] = [{ pfad: "/einstellungen", de: "Einstellungen", en: "Settings" }];

function istAktiv(pathname: string, r: Reiter): boolean {
  return r.genau === true ? pathname === r.pfad : pathname === r.pfad || pathname.startsWith(`${r.pfad}/`);
}

const MENUE = "z-50 flex flex-col bg-flaeche py-1 shadow-schwebe";
const EINTRAG = "flex h-11 cursor-pointer items-center gap-2 px-4 text-sm outline-none select-none data-[highlighted]:bg-grund";

export function Rahmen({ name, aufAbmelden }: { name: string; aufAbmelden: () => void }) {
  const navigate = useNavigate();
  const t = useT();

  const abmelden = () => {
    void meldeAb().then(() => {
      aufAbmelden();
      void navigate("/");
    });
  };

  return (
    <div className="min-h-screen bg-grund text-text">
      <header className="bg-flaeche">
        <div className="flex min-h-14 items-center gap-3 border-b border-linie px-4 sm:gap-4 sm:px-6">
          <NavLink to="/" aria-label={t("Übersicht", "Overview")} className="flex shrink-0">
            <img src={axon} alt="Neoception AXON" className="block h-auto w-[72px] dark:invert" />
          </NavLink>
          <span aria-hidden="true" className="hidden h-7 w-px shrink-0 bg-linie sm:block" />
          <span className="hidden min-w-0 truncate text-xs font-semibold tracking-[0.14em] text-primaer-dunkel uppercase sm:block">
            Factory-X Connector
          </span>

          <span className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <ConnectorWahl />
            <SprachWahl />
            <span className="hidden min-w-0 truncate text-sm font-medium xl:block">{name}</span>
            <Knopf art="rand" className="hidden h-[34px] px-3.5 text-[13px] sm:inline-flex" onClick={abmelden}>
              {t("Abmelden", "Sign out")}
            </Knopf>
            <span className="lg:hidden">
              <Hauptmenue name={name} aufAbmelden={abmelden} />
            </span>
          </span>
        </div>

        <nav aria-label={t("Hauptnavigation", "Main navigation")} className="hidden border-b border-linie lg:block">
          <div className="mx-auto flex max-w-[1200px] gap-0.5 px-4">
            {HAUPT.map((r) => (
              <NavLink
                key={r.pfad}
                to={r.pfad}
                end={r.genau === true}
                className={({ isActive }) =>
                  cn(
                    "flex h-[46px] shrink-0 items-center px-3 text-sm",
                    isActive
                      ? "font-semibold text-text shadow-[inset_0_-2px_0_var(--color-primaer)]"
                      : "font-medium text-text-hinweis hover:text-text",
                  )
                }
              >
                {t(r.de, r.en)}
              </NavLink>
            ))}
            <MehrMenue />
          </div>
        </nav>
      </header>

      <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pt-8 pb-16 sm:pt-10">
        <Outlet />
      </main>
    </div>
  );
}

/** Gesundheitspunkt: gruen, rot pulsierend, grau solange unbekannt. */
export function Gesundheitspunkt({ gesund }: { gesund: boolean | null }) {
  return (
    <span className="relative inline-flex size-2.5 shrink-0">
      {gesund === false && <span className="absolute inset-0 animate-ping rounded-full bg-fehler opacity-60" />}
      <span
        className={cn(
          "relative inline-flex size-2.5 rounded-full",
          gesund === null ? "bg-neutral" : gesund ? "bg-primaer" : "bg-fehler",
        )}
      />
    </span>
  );
}

function ConnectorWahl() {
  const t = useT();
  const { sprache } = useEinstellungen();
  const { liste, aktiv, waehle, gesundheit } = useConnector();
  const navigate = useNavigate();
  const titel =
    gesundheit === null
      ? t("Verbindung wird geprüft", "Checking connection")
      : gesundheit.gesund
        ? t(`Verbindung zum Connector steht (${relativ(Date.parse(gesundheit.geprueft), sprache)})`, `Connection to connector established (${relativ(Date.parse(gesundheit.geprueft), sprache)})`)
        : t("Verbindung zum Connector gestört", "Connection to connector failed");

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          title={titel}
          aria-label={`${t("Connector", "Connector")}: ${aktiv?.name ?? ""}. ${titel}`}
          className="flex h-[34px] min-w-0 items-center gap-2 border border-linie px-3 text-[13px] font-semibold hover:bg-text/5"
        >
          <Gesundheitspunkt gesund={gesundheit === null ? null : gesundheit.gesund} />
          <span className="max-w-[10rem] truncate">{aktiv?.name ?? "…"}</span>
          <span aria-hidden="true" className="text-xs text-text-hinweis">
            ▾
          </span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={cn(MENUE, "min-w-[16rem]")}>
          <DropdownMenu.Label className="px-4 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">
            {t("Connector wählen", "Choose connector")}
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={aktiv?.id ?? ""} onValueChange={waehle}>
            {liste.map((c) => (
              <DropdownMenu.RadioItem key={c.id} value={c.id} className={cn(EINTRAG, "justify-between")}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="truncate text-[11px] text-text-hinweis">{c.standard ? t("Standard", "Default") : c.managementUrl}</span>
                </span>
                <DropdownMenu.ItemIndicator className="text-primaer-dunkel">✓</DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-linie" />
          <DropdownMenu.Item
            className={cn(EINTRAG, "font-medium text-primaer-dunkel")}
            onSelect={() => {
              void navigate("/einstellungen");
            }}
          >
            {t("Connectoren verwalten …", "Manage connectors …")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function SprachWahl() {
  const { sprache, setze } = useEinstellungen();
  return (
    <div role="radiogroup" aria-label="Sprache / Language" className="flex h-[34px] items-center rounded-full border border-linie p-0.5">
      {(["de", "en"] as const).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={sprache === s}
          onClick={() => {
            setze({ sprache: s });
          }}
          className={cn(
            "h-full rounded-full px-2.5 text-[12px] font-bold uppercase",
            sprache === s ? "bg-text text-flaeche" : "text-text-hinweis hover:text-text",
          )}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

function Hauptmenue({ name, aufAbmelden }: { name: string; aufAbmelden: () => void }) {
  const navigate = useNavigate();
  const t = useT();
  const { pathname } = useLocation();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={t("Menü", "Menu")} className="flex size-10 items-center justify-center border border-linie text-text">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16" />
            <path d="M4 12h16" />
            <path d="M4 17h16" />
          </svg>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={cn(MENUE, "w-[min(17rem,calc(100vw-2rem))]")}>
          {[...HAUPT, ...MEHR].map((r) => (
            <DropdownMenu.Item
              key={r.pfad}
              onSelect={() => {
                void navigate(r.pfad);
              }}
              className={cn(
                EINTRAG,
                istAktiv(pathname, r) ? "font-semibold text-text shadow-[inset_3px_0_0_var(--color-primaer)]" : "font-medium text-text-hinweis",
              )}
            >
              {t(r.de, r.en)}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-linie" />
          <DropdownMenu.Label className="truncate px-4 pt-1 pb-2 text-xs text-text-hinweis">
            {t("Angemeldet als", "Signed in as")} {name}
          </DropdownMenu.Label>
          <DropdownMenu.Item onSelect={aufAbmelden} className={cn(EINTRAG, "font-medium")}>
            {t("Abmelden", "Sign out")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function MehrMenue() {
  const navigate = useNavigate();
  const t = useT();
  const { pathname } = useLocation();
  const aktiv = MEHR.find((r) => istAktiv(pathname, r));
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-[46px] shrink-0 items-center gap-1.5 px-3 text-sm",
            aktiv !== undefined ? "font-semibold text-text shadow-[inset_0_-2px_0_var(--color-primaer)]" : "font-medium text-text-hinweis hover:text-text",
          )}
        >
          {aktiv !== undefined ? t(aktiv.de, aktiv.en) : t("Mehr", "More")}
          <span aria-hidden="true" className="text-xs">
            ▾
          </span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={2} className={cn(MENUE, "min-w-[12rem]")}>
          {MEHR.map((r) => (
            <DropdownMenu.Item
              key={r.pfad}
              onSelect={() => {
                void navigate(r.pfad);
              }}
              className={cn(EINTRAG, istAktiv(pathname, r) ? "font-semibold text-text shadow-[inset_3px_0_0_var(--color-primaer)]" : "font-medium text-text-hinweis")}
            >
              {t(r.de, r.en)}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
