import { describe, expect, it } from "vitest";
import {
  generateTemporaryPassword,
  generateToken,
  hashSecret,
  hashToken,
  safeEqual,
  TOKEN_PATTERN,
  verifySecret,
} from "./secrets";

describe("hachage Argon2id", () => {
  it("produit un hachage Argon2id avec les paramètres de l'OWASP", async () => {
    const hashed = await hashSecret("une phrase de passe assez longue");
    expect(hashed).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("vérifie le bon secret et refuse les autres", async () => {
    const hashed = await hashSecret("une phrase de passe assez longue");
    expect(await verifySecret(hashed, "une phrase de passe assez longue")).toBe(true);
    expect(await verifySecret(hashed, "une phrase de passe assez longuE")).toBe(false);
    expect(await verifySecret(hashed, "")).toBe(false);
  });

  it("sale chaque hachage (deux hachages du même secret diffèrent)", async () => {
    expect(await hashSecret("1234")).not.toBe(await hashSecret("1234"));
  });

  it("refuse un hachage illisible sans lever d'erreur", async () => {
    expect(await verifySecret("pas-un-hachage", "x")).toBe(false);
  });
});

describe("jetons", () => {
  it("génère des jetons de 32 octets, tous différents", () => {
    const tokens = new Set(Array.from({ length: 50 }, generateToken));
    expect(tokens.size).toBe(50);
    for (const token of tokens) {
      expect(token).toMatch(TOKEN_PATTERN);
      expect(Buffer.from(token, "base64url")).toHaveLength(32);
    }
  });

  it("garde une empreinte SHA-256 stable, jamais le jeton lui-même", () => {
    const token = generateToken();
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
  });

  it("compare en temps constant", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("mot de passe temporaire", () => {
  it("a 4 groupes de 4 caractères faciles à lire", () => {
    for (let i = 0; i < 20; i++) {
      expect(generateTemporaryPassword()).toMatch(
        /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/,
      );
    }
  });

  it("respecte la longueur minimale d'un mot de passe", () => {
    expect(generateTemporaryPassword().length).toBeGreaterThanOrEqual(12);
  });
});
