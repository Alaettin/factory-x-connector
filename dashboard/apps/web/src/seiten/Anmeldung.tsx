import { useState, type FormEvent } from "react";
import { ApiFehler, api } from "../lib/api.js";
import { useEinstellungen, useT } from "../lib/einstellungen.js";
import { Feld, Fehlerhinweis, Knopf, cn } from "../bausteine/basis.js";
import keyvisual from "../assets/keyvisual.webp";
import axon from "../assets/axon-logo.svg";

/** Anmeldung wie in der NAMUR-App: Keyvisual, weisse Karte, eine Meldung fuer jeden Fehlfall. */
export function Anmeldung({ aufAngemeldet }: { aufAngemeldet: () => void }) {
  const t = useT();
  const { sprache, setze } = useEinstellungen();
  const [email, setzeEmail] = useState("");
  const [passwort, setzePasswort] = useState("");
  const [fehler, setzeFehler] = useState<string | null>(null);
  const [laeuft, setzeLaeuft] = useState(false);

  async function absenden(e: FormEvent) {
    e.preventDefault();
    setzeLaeuft(true);
    setzeFehler(null);
    try {
      await api("/api/auth/anmelden", { method: "POST", body: JSON.stringify({ email, passwort }) });
      aufAngemeldet();
    } catch (ursache) {
      const status = ursache instanceof ApiFehler ? ursache.status : 0;
      setzeFehler(
        status === 429
          ? t("Zu viele Versuche. Bitte in einigen Minuten erneut probieren.", "Too many attempts. Please try again in a few minutes.")
          : status === 0
            ? t("Keine Verbindung zum Dienst.", "No connection to the service.")
            : t("E-Mail oder Passwort ist nicht korrekt.", "Email or password is not correct."),
      );
    } finally {
      setzeLaeuft(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-grund px-4 py-12">
      <img src={keyvisual} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full object-cover dark:opacity-20" />
      <main className="relative flex w-full max-w-[420px] flex-col gap-7 bg-flaeche p-6 shadow-[0_18px_48px_rgba(27,29,38,0.13)] sm:p-10">
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <img src={axon} alt="Neoception AXON" className="block h-auto w-[84px] dark:invert" />
            <div className="flex rounded-full border border-linie p-0.5" role="radiogroup" aria-label="Sprache / Language">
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
                    "h-7 rounded-full px-2.5 text-[12px] font-bold uppercase",
                    sprache === s ? "bg-text text-flaeche" : "text-text-hinweis",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-[0.14em] text-primaer-dunkel uppercase">Factory-X Connector</span>
            <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em]">{t("Anmelden", "Sign in")}</h1>
          </div>
        </div>

        {fehler !== null && <Fehlerhinweis>{fehler}</Fehlerhinweis>}

        <form className="flex flex-col gap-4.5" onSubmit={(e) => void absenden(e)}>
          <label className="flex flex-col gap-2 text-[13px] font-semibold">
            {t("E-Mail", "Email")}
            <Feld
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => {
                setzeEmail(e.target.value);
              }}
            />
          </label>
          <label className="flex flex-col gap-2 text-[13px] font-semibold">
            {t("Passwort", "Password")}
            <Feld
              type="password"
              autoComplete="current-password"
              required
              value={passwort}
              onChange={(e) => {
                setzePasswort(e.target.value);
              }}
            />
          </label>
          <Knopf type="submit" className="mt-1.5 h-12 text-base" disabled={laeuft}>
            {laeuft ? t("Wird geprüft …", "Checking …") : t("Anmelden", "Sign in")}
          </Knopf>
        </form>
      </main>
    </div>
  );
}
