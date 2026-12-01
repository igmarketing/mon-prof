/**
 * Règles de durée des sessions (docs/comptes-securite.md).
 * Fonctions pures, testées sans base de données.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Session de 30 jours glissants : l'enfant n'a pas à attendre le parent. */
export const SESSION_TTL_MS = 30 * DAY;

/** On prolonge la session au plus une fois par jour (évite une écriture à chaque page). */
export const SESSION_RENEW_INTERVAL_MS = DAY;

/** L'espace parent redemande le mot de passe 10 minutes après la dernière saisie. */
export const PARENT_MODE_TTL_MS = 10 * MINUTE;

export function sessionExpiry(now: Date): Date {
  return new Date(now.getTime() + SESSION_TTL_MS);
}

export function isSessionExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}

/** Vrai si la session doit être prolongée (dernière prolongation il y a plus d'un jour). */
export function shouldRenewSession(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() - now.getTime() < SESSION_TTL_MS - SESSION_RENEW_INTERVAL_MS;
}

/** Vrai si le mot de passe a été saisi il y a moins de 10 minutes sur cet appareil. */
export function isParentModeActive(parentVerifiedAt: Date | null, now: Date): boolean {
  if (parentVerifiedAt === null) {
    return false;
  }
  const age = now.getTime() - parentVerifiedAt.getTime();
  return age >= 0 && age < PARENT_MODE_TTL_MS;
}
