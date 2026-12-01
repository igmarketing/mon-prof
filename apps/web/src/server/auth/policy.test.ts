import { describe, expect, it } from "vitest";
import {
  isParentModeActive,
  isSessionExpired,
  PARENT_MODE_TTL_MS,
  SESSION_TTL_MS,
  sessionExpiry,
  shouldRenewSession,
} from "./policy";

const now = new Date("2026-12-01T15:00:00Z");
const minutes = (n: number) => n * 60_000;
const days = (n: number) => n * 24 * 60 * 60_000;

describe("durée des sessions", () => {
  it("dure 30 jours", () => {
    expect(sessionExpiry(now).getTime() - now.getTime()).toBe(SESSION_TTL_MS);
    expect(SESSION_TTL_MS).toBe(days(30));
  });

  it("expire à la date prévue", () => {
    expect(isSessionExpired(new Date(now.getTime() + 1), now)).toBe(false);
    expect(isSessionExpired(now, now)).toBe(true);
    expect(isSessionExpired(new Date(now.getTime() - 1), now)).toBe(true);
  });

  it("se prolonge au plus une fois par jour (30 jours glissants)", () => {
    const fresh = sessionExpiry(now);
    expect(shouldRenewSession(fresh, now)).toBe(false);
    expect(shouldRenewSession(fresh, new Date(now.getTime() + days(1) - 1))).toBe(false);
    expect(shouldRenewSession(fresh, new Date(now.getTime() + days(1) + 1))).toBe(true);
  });
});

describe("mode parent protégé", () => {
  it("reste ouvert 10 minutes après la saisie du mot de passe", () => {
    expect(PARENT_MODE_TTL_MS).toBe(minutes(10));
    expect(isParentModeActive(now, now)).toBe(true);
    expect(isParentModeActive(new Date(now.getTime() - minutes(9)), now)).toBe(true);
  });

  it("se referme après 10 minutes", () => {
    expect(isParentModeActive(new Date(now.getTime() - minutes(10)), now)).toBe(false);
    expect(isParentModeActive(new Date(now.getTime() - days(1)), now)).toBe(false);
  });

  it("est fermé sans saisie ou avec une date dans le futur", () => {
    expect(isParentModeActive(null, now)).toBe(false);
    expect(isParentModeActive(new Date(now.getTime() + minutes(1)), now)).toBe(false);
  });
});
