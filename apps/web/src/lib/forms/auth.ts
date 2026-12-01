import { z } from "zod";

/** Noms d'utilisateur en minuscules : « Parent » et « parent » sont le même compte. */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export const PASSWORD_MIN_LENGTH = 12;
/** Limite haute : évite de hacher des textes énormes. */
export const PASSWORD_MAX_LENGTH = 200;

export const usernameSchema = z
  .string()
  .transform(normalizeUsername)
  .pipe(
    z
      .string()
      .min(3, "Le nom d'utilisateur doit avoir au moins 3 caractères.")
      .max(32, "Le nom d'utilisateur doit avoir au plus 32 caractères.")
      .regex(
        /^[a-z0-9][a-z0-9._-]*$/,
        "Lettres sans accents, chiffres, point, tiret ou trait de soulignement seulement.",
      ),
  );

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Le mot de passe doit avoir au moins ${PASSWORD_MIN_LENGTH} caractères.`)
  .max(PASSWORD_MAX_LENGTH, `Le mot de passe doit avoir au plus ${PASSWORD_MAX_LENGTH} caractères.`);

/** Mot de passe saisi pour se connecter (pas de règle de longueur minimale à vérifier). */
const enteredPasswordSchema = z
  .string()
  .min(1, "Entre ton mot de passe.")
  .max(PASSWORD_MAX_LENGTH, "Mot de passe trop long.");

const confirmationMessage = "Les deux mots de passe ne sont pas pareils.";

export const installSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(1, "Colle le jeton d'installation affiché dans les journaux.")
      .max(100, "Ce jeton est trop long."),
    username: usernameSchema,
    password: newPasswordSchema,
    confirmation: z.string(),
  })
  .refine((data) => data.password === data.confirmation, {
    message: confirmationMessage,
    path: ["confirmation"],
  });
export type InstallInput = z.infer<typeof installSchema>;

export const loginSchema = z.object({
  username: z
    .string()
    .transform(normalizeUsername)
    .pipe(z.string().min(1, "Entre ton nom d'utilisateur.").max(32, "Nom d'utilisateur trop long.")),
  password: enteredPasswordSchema,
});

export const unlockSchema = z.object({
  password: enteredPasswordSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: enteredPasswordSchema,
    newPassword: newPasswordSchema,
    confirmation: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmation, {
    message: confirmationMessage,
    path: ["confirmation"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Le nouveau mot de passe doit être différent de l'actuel.",
    path: ["newPassword"],
  });

/**
 * Adresse de retour après connexion ou déverrouillage : seulement un chemin de l'app
 * (jamais un autre site, ni `//exemple.com`).
 */
export function safeReturnPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return fallback;
  }
  if (value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return fallback;
  }
  return value;
}
