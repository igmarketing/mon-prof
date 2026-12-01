import { describe, expect, it } from "vitest";
import { formatRetryDelay, RateLimiter } from "./rate-limit";

function limiter(maxFailures = 3, windowMs = 60_000) {
  let now = 1_000_000;
  const instance = new RateLimiter({ maxFailures, windowMs }, () => now);
  return { instance, advance: (ms: number) => (now += ms) };
}

describe("limitation des tentatives", () => {
  it("permet les essais jusqu'au maximum d'échecs, puis bloque", () => {
    const { instance } = limiter(3);
    for (let i = 0; i < 3; i++) {
      expect(instance.check("nip:a").allowed).toBe(true);
      instance.fail("nip:a");
    }
    const status = instance.check("nip:a");
    expect(status.allowed).toBe(false);
    expect(status.retryAfterMs).toBe(60_000);
  });

  it("débloque à la fin de la fenêtre", () => {
    const { instance, advance } = limiter(2);
    instance.fail("k");
    instance.fail("k");
    advance(30_000);
    expect(instance.check("k")).toEqual({ allowed: false, retryAfterMs: 30_000 });
    advance(30_000);
    expect(instance.check("k").allowed).toBe(true);
  });

  it("efface les échecs après une réussite", () => {
    const { instance } = limiter(2);
    instance.fail("k");
    instance.reset("k");
    instance.fail("k");
    expect(instance.check("k").allowed).toBe(true);
  });

  it("compte chaque clé à part (un enfant ne bloque pas l'autre)", () => {
    const { instance } = limiter(1);
    instance.fail("nip:a");
    expect(instance.check("nip:a").allowed).toBe(false);
    expect(instance.check("nip:b").allowed).toBe(true);
  });
});

describe("délai lisible", () => {
  it("arrondit à la minute supérieure", () => {
    expect(formatRetryDelay(1)).toBe("1 minute");
    expect(formatRetryDelay(60_000)).toBe("1 minute");
    expect(formatRetryDelay(61_000)).toBe("2 minutes");
  });
});
