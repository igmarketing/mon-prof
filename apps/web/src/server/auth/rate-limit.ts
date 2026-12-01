/**
 * Limitation des tentatives (connexion, installation, NIP, déverrouillage de l'espace parent).
 * En mémoire : un seul conteneur `web`. Un redémarrage remet les compteurs à zéro, ce qui
 * n'aide pas un attaquant (il ne contrôle pas le conteneur).
 */

export interface RateLimitOptions {
  /** Nombre d'échecs permis dans la fenêtre. */
  maxFailures: number;
  windowMs: number;
}

export interface RateLimitStatus {
  allowed: boolean;
  /** Délai avant le prochain essai permis (0 si permis). */
  retryAfterMs: number;
}

const MAX_KEYS = 10_000;

export class RateLimiter {
  private readonly entries = new Map<string, { failures: number; resetAt: number }>();

  constructor(
    private readonly options: RateLimitOptions,
    private readonly now: () => number = Date.now,
  ) {}

  check(key: string): RateLimitStatus {
    const entry = this.current(key);
    if (entry === undefined || entry.failures < this.options.maxFailures) {
      return { allowed: true, retryAfterMs: 0 };
    }
    return { allowed: false, retryAfterMs: entry.resetAt - this.now() };
  }

  /** Compte un échec. La fenêtre part du premier échec. */
  fail(key: string): void {
    const entry = this.current(key);
    if (entry !== undefined) {
      entry.failures += 1;
      return;
    }
    if (this.entries.size >= MAX_KEYS) {
      this.prune();
    }
    this.entries.set(key, { failures: 1, resetAt: this.now() + this.options.windowMs });
  }

  /** Réussite : on efface les échecs. */
  reset(key: string): void {
    this.entries.delete(key);
  }

  private current(key: string) {
    const entry = this.entries.get(key);
    if (entry !== undefined && entry.resetAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private prune(): void {
    const now = this.now();
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) {
        this.entries.delete(key);
      }
    }
    if (this.entries.size >= MAX_KEYS) {
      // Ne devrait pas arriver avec un ou deux comptes : on repart à zéro plutôt que de grossir.
      this.entries.clear();
    }
  }
}

const MINUTE = 60_000;

interface Limiters {
  login: RateLimiter;
  install: RateLimiter;
  unlock: RateLimiter;
  pin: RateLimiter;
}

const store = globalThis as typeof globalThis & { __monProfLimiters?: Limiters };

/** Limiteurs partagés par tout le processus. */
export function limiters(): Limiters {
  store.__monProfLimiters ??= {
    // Par adresse IP et par nom d'utilisateur.
    login: new RateLimiter({ maxFailures: 10, windowMs: 15 * MINUTE }),
    install: new RateLimiter({ maxFailures: 10, windowMs: 15 * MINUTE }),
    unlock: new RateLimiter({ maxFailures: 5, windowMs: 15 * MINUTE }),
    // NIP à 4 chiffres : 5 essais par 5 minutes et par enfant (10 000 combinaisons ≈ 7 jours).
    pin: new RateLimiter({ maxFailures: 5, windowMs: 5 * MINUTE }),
  };
  return store.__monProfLimiters;
}

/** « 3 minutes », « 1 minute » : délai lisible pour les messages. */
export function formatRetryDelay(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}
