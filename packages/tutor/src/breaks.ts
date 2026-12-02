import type { SessionState } from "./state";
import { normalizeText } from "./state";

/**
 * Pause bouge (docs/tdah-pedagogie.md) : c'est le code qui dit quand elle est due, pas la place de
 * l'étape dans le plan (corrigé à la demande du parent, 2 décembre 2026 : elle arrivait après le
 * premier exercice). Le temps se compte en minutes de travail : depuis la fin de l'accueil (les
 * questions de l'ouverture ne comptent pas), puis depuis la dernière pause. Le parent peut
 * désactiver les pauses dans le profil.
 */

export interface BreakSettings {
  /** Pauses bouge activées par le parent. */
  enabled: boolean;
  /** Minutes de travail entre deux pauses (profil de l'enfant). */
  everyMinutes: number;
}

export type BreakStatus =
  | { kind: "desactivees" }
  /** Encore à l'accueil : le compteur n'est pas parti. */
  | { kind: "ouverture" }
  | { kind: "pas_encore"; travail: number; dans: number }
  | { kind: "due"; travail: number };

/** Où en est le compteur de la pause bouge. */
export function breakStatus(state: SessionState, settings: BreakSettings, now: Date, sessionStartedAt: Date): BreakStatus {
  if (!settings.enabled) return { kind: "desactivees" };
  // Anciennes séances (sans début du travail) : depuis le début de la séance, comme avant.
  const since =
    state.moveBreaks.lastAt ?? state.plan.travail ?? (state.plan.etape === "accueil" ? null : sessionStartedAt.toISOString());
  if (since === null) return { kind: "ouverture" };
  const travail = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / 60_000));
  return travail >= settings.everyMinutes
    ? { kind: "due", travail }
    : { kind: "pas_encore", travail, dans: settings.everyMinutes - travail };
}

/** L'enfant demande une pause, en parlant ou en touchant un bouton (« 🤸 Une pause »). */
export function asksForBreak(text: string | null | undefined): boolean {
  if (text === null || text === undefined) return false;
  return /\bpause\b|\bbouger\b|\bje suis (?:tanne|fatigue)|\bj'ai besoin de bouger/.test(normalizeText(text));
}

/**
 * Raison d'une pause bouge avant l'heure, ou null : seulement s'il décroche (signaux comptés par
 * le code), au 3e détour (escalade), par une journée difficile après la moitié du temps, ou s'il
 * la demande. Sinon, le prof attend que la pause soit due.
 */
export function earlyBreakReason(
  state: SessionState,
  status: BreakStatus,
  settings: BreakSettings,
  childAsked: boolean,
): string | null {
  if (childAsked) return "il la demande";
  if (state.signaux.jeSaisPas >= 2 || state.signaux.rapides >= 2 || state.consecutiveErrors >= 3) return "il décroche";
  if (state.detours.total >= 2) return "3e détour";
  const travail = status.kind === "pas_encore" || status.kind === "due" ? status.travail : 0;
  if (state.humeur === "pluie" && travail >= settings.everyMinutes / 2) return "journée difficile";
  return null;
}

/** Ligne de l'état du moment sur la pause bouge. */
export function renderBreakStatus(status: BreakStatus, count: number): string {
  const done = count > 0 ? ` (${count} faite${count > 1 ? "s" : ""})` : "";
  switch (status.kind) {
    case "desactivees":
      return "- Pause bouge : désactivées par le parent. N'en propose pas et n'en lance pas.";
    case "ouverture":
      return "- Pause bouge : pas pendant l'accueil. Le compteur part au début du travail.";
    case "pas_encore":
      return `- Pause bouge : pas encore${done}, dans environ ${status.dans} min de travail. Ne la propose pas avant, sauf s'il décroche ou la demande.`;
    case "due":
      return `- Pause bouge : c'est le temps${done}, ${status.travail} min de travail sans pause. Lance pause_bouge maintenant, à la fin de l'exercice en cours.`;
  }
}
