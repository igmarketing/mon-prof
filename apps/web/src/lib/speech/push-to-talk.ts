/**
 * Règles du bouton micro, pensées pour un enfant : les deux gestes fonctionnent.
 * - Clic court : on commence à écouter ; un deuxième clic envoie.
 * - Bouton (ou barre d'espace) maintenu : on écoute tant qu'il est enfoncé ; relâcher envoie.
 */

/** Au-delà de cette durée, l'appui est un « maintien » : relâcher envoie. */
export const HOLD_THRESHOLD_MS = 400;

/** Un enregistrement plus court est un appui accidentel : on l'ignore sans message d'erreur. */
export const MIN_RECORDING_MS = 300;

/**
 * Après le relâchement, on écoute encore un instant : on relâche souvent le
 * bouton pendant la dernière syllabe, et ce bout de mot serait perdu.
 */
export const RELEASE_TAIL_MS = 250;

export type PressAction = "start" | "stop" | "ignore";
export type ReleaseAction = "stop" | "keep-listening" | "ignore";

/** Que faire quand on appuie ? */
export function onPress(state: { listening: boolean; busy: boolean }): PressAction {
  if (state.listening) {
    return "stop";
  }
  return state.busy ? "ignore" : "start";
}

/** Que faire quand on relâche ? Seulement si cet appui a lancé l'écoute. */
export function onRelease(pressStartedListening: boolean, pressDurationMs: number): ReleaseAction {
  if (!pressStartedListening) {
    return "ignore";
  }
  return pressDurationMs >= HOLD_THRESHOLD_MS ? "stop" : "keep-listening";
}
