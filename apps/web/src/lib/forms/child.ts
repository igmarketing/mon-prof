import { CHILD_SEXES, TEXT_SIZES, TUTOR_CHARACTERS, VOICE_SPEEDS } from "@mon-prof/db/constants";
import { z } from "zod";
import { checkbox, optionalText } from "./form-data";

/** Années couvertes pour l'instant (3e et 4e année, voir CLAUDE.md). */
export const SUPPORTED_GRADES = [3, 4] as const;

/** Années qu'on peut avoir reprises : 0 = maternelle, puis 1re à 6e année. */
export const REPEATABLE_GRADES = [0, 1, 2, 3, 4, 5, 6] as const;

export const PIN_PATTERN = /^\d{4}$/;

/** Prénom ou nom du prof : lettres (accents compris), espaces, traits d'union, apostrophes. */
const NAME_PATTERN = /^\p{L}[\p{L}\p{M}'’ -]*$/u;

function nameSchema(label: string, max: number) {
  return z
    .string()
    .trim()
    .min(1, `${label} est obligatoire.`)
    .max(max, `${label} : ${max} caractères au maximum.`)
    .regex(NAME_PATTERN, `${label} : lettres, espaces, traits d'union et apostrophes seulement.`);
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Date invalide.");

const birthDateSchema = isoDate.refine((value) => {
  const year = Number(value.slice(0, 4));
  return year >= 2005 && new Date(`${value}T00:00:00Z`).getTime() <= Date.now();
}, "Date de naissance invalide.");

/** « 2026-2027 » : deux années qui se suivent. */
const schoolYearSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{4}$/, "Format attendu : 2026-2027.")
  .refine((value) => {
    const [start, end] = value.split("-").map(Number);
    return end === start + 1 && start >= 2020 && start <= 2100;
  }, "Format attendu : 2026-2027.");

const minutes = (min: number, max: number, label: string) =>
  z.coerce
    .number(`${label} : entre ${min} et ${max} minutes.`)
    .int(`${label} : un nombre entier.`)
    .min(min, `${label} : entre ${min} et ${max} minutes.`)
    .max(max, `${label} : entre ${min} et ${max} minutes.`);

/** Champs communs à la création et à la modification d'un profil. */
const profileShape = {
  firstName: nameSchema("Le prénom", 40),
  sex: z.enum(CHILD_SEXES, "Choisis fille ou garçon."),
  birthDate: birthDateSchema,
  grade: z.coerce
    .number()
    .int()
    .refine(
      (grade): grade is (typeof SUPPORTED_GRADES)[number] =>
        (SUPPORTED_GRADES as readonly number[]).includes(grade),
      "Seules la 3e et la 4e année sont offertes pour l'instant.",
    ),
  schoolYear: schoolYearSchema,
  repeatedGrades: z
    .array(
      z.coerce
        .number()
        .int()
        .refine((g) => (REPEATABLE_GRADES as readonly number[]).includes(g), "Année invalide."),
    )
    .max(REPEATABLE_GRADES.length)
    .transform((grades) => [...new Set(grades)].sort((a, b) => a - b)),
  adhd: checkbox,
  sessionMinutes: minutes(10, 60, "Durée de séance"),
  /** Pauses bouge pendant la séance (case cochée par défaut ; le parent peut les désactiver). */
  moveBreaks: checkbox,
  breakEveryMinutes: minutes(3, 30, "Pause bouge"),
  helps: optionalText(500, "Ce qui l'aide"),
  discourages: optionalText(500, "Ce qui le décourage"),
  interests: optionalText(500, "Intérêts"),
  /** Le prof choisi par l'enfant : il donne aussi la voix et le nom du prof. */
  tutorCharacter: z.enum(TUTOR_CHARACTERS, "Choisis un prof."),
  calmMode: checkbox,
  voiceSpeed: z.enum(VOICE_SPEEDS, "Vitesse invalide."),
  textSize: z.enum(TEXT_SIZES, "Taille invalide."),
  wideLetterSpacing: checkbox,
};

/** NIP facultatif : vide = pas de NIP. */
const optionalPin = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === undefined || value === "" ? null : value))
  .pipe(z.string().regex(PIN_PATTERN, "Le NIP doit avoir exactement 4 chiffres.").nullable());

const breakShorterThanSession = {
  check: (data: { sessionMinutes: number; breakEveryMinutes: number; moveBreaks: boolean }) =>
    !data.moveBreaks || data.breakEveryMinutes < data.sessionMinutes,
  options: {
    message: "La pause bouge doit revenir avant la fin de la séance.",
    path: ["breakEveryMinutes"],
  },
};

export const createChildSchema = z
  .object({
    ...profileShape,
    pin: optionalPin,
  })
  .refine(breakShorterThanSession.check, breakShorterThanSession.options);
export type CreateChildInput = z.infer<typeof createChildSchema>;

export const PIN_ACTIONS = ["keep", "set", "remove"] as const;

export const updateChildSchema = z
  .object({
    ...profileShape,
    pinAction: z.enum(PIN_ACTIONS).default("keep"),
    pin: optionalPin,
  })
  .refine(breakShorterThanSession.check, breakShorterThanSession.options)
  .refine((data) => data.pinAction !== "set" || data.pin !== null, {
    message: "Entre le nouveau NIP (4 chiffres).",
    path: ["pin"],
  });
export type UpdateChildInput = z.infer<typeof updateChildSchema>;

/** NIP saisi par l'enfant pour ouvrir son profil. */
export const pinEntrySchema = z.object({
  pin: z.string().trim().regex(PIN_PATTERN, "Le NIP a 4 chiffres."),
});

export const childIdSchema = z.uuid();

/** Compare sans majuscules, accents, espaces superflus ni apostrophe typographique. */
function comparableName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Suppression d'un profil : le parent confirme en écrivant le prénom de l'enfant (protège d'un
 * clic de trop). Majuscules et accents ne comptent pas.
 */
export function confirmsChildName(typed: unknown, firstName: string): boolean {
  return typeof typed === "string" && comparableName(typed) !== "" && comparableName(typed) === comparableName(firstName);
}

/** Âge en années révolues à une date donnée. */
export function ageOn(birthDate: string, now: Date): number {
  const [year, month, day] = birthDate.split("-").map(Number);
  let age = now.getFullYear() - year;
  const beforeBirthday =
    now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day);
  if (beforeBirthday) {
    age -= 1;
  }
  return age;
}

/** Année scolaire en cours au Québec (elle commence à la fin d'août). */
export function currentSchoolYear(now: Date): string {
  const start = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
}
