import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

/**
 * Hachage des mots de passe et des NIP : Argon2id (algorithme par défaut de la
 * bibliothèque), paramètres recommandés par l'OWASP : 19 Mio, 2 passes, 1 fil.
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashSecret(secret: string): Promise<string> {
  return hash(secret, ARGON2_OPTIONS);
}

/** Vrai si le secret correspond au hachage. Un hachage illisible ne correspond jamais. */
export async function verifySecret(hashed: string, secret: string): Promise<boolean> {
  try {
    return await verify(hashed, secret);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;

/**
 * Vérification factice quand le compte n'existe pas : la réponse prend le même temps,
 * ce qui empêche de deviner les noms d'utilisateur au chronomètre.
 */
export async function burnVerification(secret: string): Promise<void> {
  dummyHash ??= hashSecret(randomBytes(16).toString("hex"));
  await verifySecret(await dummyHash, secret);
}

/** Jeton aléatoire de 32 octets (témoin de session, jeton d'installation). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Forme d'un jeton produit par `generateToken` (43 caractères base64url). */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Empreinte SHA-256 (hexadécimal) : c'est elle qu'on garde en base, jamais le jeton. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Comparaison en temps constant de deux chaînes. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Sans i, l, o, 0 ni 1 : rien qui se confonde à la lecture. */
const TEMP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/**
 * Mot de passe temporaire (`pnpm admin:reset-password`) : 4 groupes de 4 caractères,
 * environ 79 bits d'entropie. Ex. « k7mx-2qhd-v9tr-c4np ».
 */
export function generateTemporaryPassword(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let group = "";
    for (let i = 0; i < 4; i++) {
      group += TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)];
    }
    groups.push(group);
  }
  return groups.join("-");
}
