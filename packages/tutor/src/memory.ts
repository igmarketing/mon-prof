import { z } from "zod";
import { formatDateFr, quebecDate, quebecTime } from "./calendar";
import { HUMEUR_INFO, type Humeur, PLAN_STEPS, starsOf, type PlanState } from "./plan";

/**
 * Mémoire narrative du prof (phase 5 ; docs/memoire.md). Hindsight garde ce que le prof sait de
 * l'enfant : une banque « profil » pour toute la scolarité (qui il est, ce qui l'aide, la
 * relation) et une banque par année scolaire (notions travaillées, erreurs récurrentes,
 * stratégies). Ce module est sans accès au réseau : identifiants de banque, missions, modèles
 * mentaux, et textes envoyés à la mémoire ou montrés au prof.
 *
 * La maîtrise des notions ne vient jamais d'ici : elle est calculée par le code (mastery.ts).
 */

export type MemoryBankKind = "profil" | "annee";

/** Début commun des identifiants de banque d'un enfant (profil et chaque année). */
export function childBankPrefix(childId: string): string {
  return `enfant-${childId}-`;
}

/** Identifiant de banque opaque (jamais le prénom). */
export function profileBankId(childId: string): string {
  return `${childBankPrefix(childId)}profil`;
}

/** Banque d'une année scolaire, ex. `enfant-<id>-2026-2027`. */
export function yearBankId(childId: string, schoolYearLabel: string): string {
  if (!/^\d{4}-\d{4}$/.test(schoolYearLabel)) throw new Error(`Année scolaire invalide : ${schoolYearLabel}`);
  return `${childBankPrefix(childId)}${schoolYearLabel}`;
}

/** Ce que chaque banque doit retenir, et ignorer (en français : la mémoire écrit en français). */
export const BANK_MISSIONS: Record<MemoryBankKind, { retain: string; reflect: string }> = {
  profil: {
    retain: [
      "Mémoire du prof virtuel d'un enfant du primaire au Québec qui a un TDAH. Retiens, en français, ce qui aide à le connaître sur plusieurs années :",
      "sa personnalité, ses intérêts et ce dont il aime parler ; ce qui l'aide, le motive ou le décourage ; sa façon d'apprendre ;",
      "les rituels, blagues et expressions partagés avec son prof ; son humeur habituelle ; vers quoi il dérive et ce qui le ramène au travail.",
      "Ignore les détails des exercices, les réponses et les notes : ils sont gardés ailleurs.",
      "Ne déduis jamais un diagnostic, un trait négatif ou une comparaison avec d'autres enfants.",
      "Les textes viennent de séances entre « Prof » (le prof virtuel) et « Élève » (l'enfant), et de notes du parent.",
    ].join(" "),
    reflect:
      "Tu aides un prof virtuel bienveillant à connaître un enfant du primaire qui a un TDAH. Réponds en français du Québec, brièvement, avec des faits tirés des souvenirs ; dis-le quand tu ne sais pas.",
  },
  annee: {
    retain: [
      "Mémoire scolaire d'une année pour le prof virtuel d'un enfant du primaire au Québec qui a un TDAH. Retiens, en français :",
      "les notions travaillées en français et en mathématique ; les erreurs qui reviennent et la vérification du code qui les a reconnues ;",
      "les explications, visuels et stratégies qui ont marché ou pas, notion par notion ; les examens annoncés, devoirs et plan de travail.",
      "Seul le code vérifie les réponses : retiens « juste » ou « pas encore juste » tel que le code l'a dit, jamais un jugement du prof.",
      "Ignore la vie personnelle et les détours hors sujet : ils sont gardés ailleurs.",
      "Les textes viennent de séances entre « Prof » (le prof virtuel) et « Élève » (l'enfant).",
    ].join(" "),
    reflect:
      "Tu aides un prof virtuel à préparer ses séances avec un enfant du primaire qui a un TDAH. Réponds en français du Québec, brièvement, avec des faits tirés des souvenirs ; dis-le quand tu ne sais pas.",
  },
};

/** Modèles mentaux (docs/memoire.md) : réponses tenues à jour par la mémoire, lues sans délai. */
export interface MentalModelDef {
  id: string;
  /** Titre montré au prof et au parent. */
  titre: string;
  question: string;
}

export const MENTAL_MODELS: Record<MemoryBankKind, readonly MentalModelDef[]> = {
  profil: [
    { id: "apprend-le-mieux", titre: "Sa façon d'apprendre", question: "Comment cet enfant apprend-il le mieux ?" },
    { id: "motive-decourage", titre: "Ce qui motive ou décourage", question: "Qu'est-ce qui le motive ? Qu'est-ce qui le décourage ?" },
    { id: "sujets-preferes", titre: "Ses sujets préférés", question: "De quoi aime-t-il parler ?" },
    {
      id: "rituels",
      titre: "Rituels et expressions partagés",
      question: "Quels rituels et quelles expressions partage-t-il avec son prof ?",
    },
    {
      id: "derives",
      titre: "Ses détours, et ce qui ramène au travail",
      question: "Vers quoi a-t-il tendance à dériver, et qu'est-ce qui le ramène au travail ?",
    },
  ],
  annee: [
    { id: "mathematique", titre: "Mathématique : forces et difficultés", question: "Forces et difficultés actuelles en mathématique" },
    { id: "francais", titre: "Français : forces et difficultés", question: "Forces et difficultés actuelles en français" },
    {
      id: "erreurs-strategies",
      titre: "Erreurs récurrentes et stratégies qui fonctionnent",
      question: "Erreurs récurrentes et stratégies qui fonctionnent",
    },
  ],
};

// ---------------------------------------------------------------------------
// Ce que le prof lit
// ---------------------------------------------------------------------------

/** Un élément de mémoire montré au prof (modèle mental ou souvenir trouvé). */
export interface MemoryNote {
  banque: MemoryBankKind;
  titre: string;
  texte: string;
}

/** Longueur maximale d'un élément montré au prof (un modèle mental peut être long). */
export const MEMORY_NOTE_MAX_CHARS = 900;

export const MemoryNoteSchema = z.object({
  banque: z.enum(["profil", "annee"]),
  titre: z.string().max(200),
  texte: z.string().max(4000),
});

/**
 * Mémoire d'une séance (colonne `memory`) : lue au début dans les modèles mentaux, complétée
 * en arrière-plan par des souvenirs sur la notion en cours.
 */
export const SessionMemory = z.object({
  notes: z.array(MemoryNoteSchema).max(20),
  /** Objectifs pour lesquels on a déjà cherché des souvenirs (dans l'ordre). */
  notions: z.array(z.string()).max(20),
});
export type SessionMemory = z.infer<typeof SessionMemory>;

/** Lit la mémoire gardée avec la séance ; illisible ou absente = vide. */
export function parseSessionMemory(value: unknown): SessionMemory | null {
  const parsed = SessionMemory.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Souvenirs trouvés sur une notion : au plus 3, ajoutés à la mémoire de la séance. */
export const NOTION_MEMORIES_MAX = 3;

/** Ajoute les souvenirs trouvés pour une notion (sans doublon, en gardant les modèles mentaux). */
export function withNotionMemories(memory: SessionMemory, objectifs: readonly string[], titre: string, found: readonly string[]): SessionMemory {
  const known = new Set(memory.notes.map((n) => n.texte));
  const fresh = found
    .map((t) => t.trim())
    .filter((t) => t !== "" && !known.has(t))
    .slice(0, NOTION_MEMORIES_MAX)
    .map((texte) => ({ banque: "annee" as const, titre: `Souvenir sur « ${titre} »`, texte }));
  return {
    notes: [...memory.notes, ...fresh].slice(-20),
    notions: [...memory.notions, ...objectifs.filter((o) => !memory.notions.includes(o))].slice(-20),
  };
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** Section « Mémoire » du contexte. */
export function renderMemories(notes: readonly MemoryNote[]): string[] {
  const usable = notes.filter((n) => n.texte.trim() !== "");
  if (usable.length === 0) {
    return ["# Mémoire", "", "Aucun souvenir pour l'instant. Ne fais pas semblant de te souvenir de séances passées."];
  }
  const lines = [
    "# Mémoire",
    "",
    "Ce que tu sais de lui, tiré des séances passées par ta mémoire (peut être incomplet). Sers-t'en pour personnaliser : ses intérêts, ce qui l'aide, vos rituels, ce qui a marché. Glisse un souvenir naturellement, au plus un par réponse. N'invente aucun autre souvenir. Les progrès et résultats que tu cites viennent seulement des « Faits de progrès » du code, jamais d'ici.",
  ];
  for (const kind of ["profil", "annee"] as const) {
    const mine = usable.filter((n) => n.banque === kind);
    if (mine.length === 0) continue;
    lines.push("", kind === "profil" ? "Qui est l'enfant :" : "Cette année à l'école :");
    lines.push(...mine.map((n) => `- ${n.titre} : ${clip(n.texte, MEMORY_NOTE_MAX_CHARS)}`));
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Ce que la mémoire reçoit à la fin d'une séance
// ---------------------------------------------------------------------------

/** Un événement de la séance, dans l'ordre. */
export type SessionLogItem =
  | { kind: "enfant" | "prof"; text: string }
  | { kind: "observation"; text: string }
  | { kind: "exercice"; consigne: string; enonce: string }
  | { kind: "verification"; juste: boolean; remarque: string | null }
  | { kind: "visuel"; description: string }
  | { kind: "pause_bouge" }
  | { kind: "detour" };

export interface SessionDigestInput {
  prenom: string;
  /** « garçon » ou « fille », pour les accords de la mémoire. */
  fille: boolean;
  niveau: string;
  tutorName: string;
  startedAt: Date;
  lastActivityAt: Date;
  humeur: Humeur | null;
  plan: PlanState;
  /** Réponses vérifiées par le code, par notion (titre lisible). */
  parNotion: readonly { titre: string; reponses: number; justes: number }[];
  log: readonly SessionLogItem[];
}

/** Longueur maximale d'un résumé de séance envoyé à la mémoire. */
export const DIGEST_MAX_CHARS = 24_000;

/**
 * Texte d'une séance pour la mémoire : un résumé calculé par le code, puis la conversation où
 * chacun est nommé (« Prof », « Élève »). Hindsight en extrait les faits selon la mission de
 * chaque banque.
 */
export function sessionDigest(input: SessionDigestInput): string {
  const minutes = Math.max(1, Math.round((input.lastActivityAt.getTime() - input.startedAt.getTime()) / 60_000));
  const day = formatDateFr(quebecDate(input.startedAt));
  const head = [
    `Séance de tutorat du ${day}, de ${quebecTime(input.startedAt)} à ${quebecTime(input.lastActivityAt)} (environ ${minutes} minutes).`,
    `Élève : ${input.prenom} (${input.fille ? "une fille" : "un garçon"}, ${input.niveau}). Prof : ${input.tutorName}, le prof virtuel.`,
    `Météo de l'humeur choisie au début : ${input.humeur === null ? "pas choisie" : `${HUMEUR_INFO[input.humeur].libelle.toLowerCase()}`}.`,
    `Étapes de la séance faites : ${input.plan.faites.length} sur ${PLAN_STEPS.length} ; étoiles gagnées : ${starsOf(input.plan)}.`,
  ];
  if (input.parNotion.length > 0) {
    head.push("Réponses vérifiées par le code :");
    head.push(...input.parNotion.map((n) => `- ${n.titre} : ${n.justes} juste${n.justes > 1 ? "s" : ""} sur ${n.reponses}.`));
  }
  const body: string[] = [];
  for (const item of input.log) {
    switch (item.kind) {
      case "enfant":
        body.push(`Élève : ${item.text}`);
        break;
      case "prof":
        body.push(`Prof : ${item.text}`);
        break;
      case "observation":
        body.push(`[Note du prof pour la mémoire : ${item.text}]`);
        break;
      case "exercice":
        body.push(`[Tableau : exercice. ${item.consigne} « ${item.enonce} »]`);
        break;
      case "verification":
        body.push(`[Vérification du code : ${item.juste ? "juste" : "pas encore juste"}${item.remarque ? ` (${item.remarque})` : ""}]`);
        break;
      case "visuel":
        body.push(`[Tableau : visuel, ${item.description}]`);
        break;
      case "pause_bouge":
        body.push("[Pause bouge]");
        break;
      case "detour":
        body.push("[Le prof note un détour hors sujet]");
        break;
    }
  }
  const header = head.join("\n");
  let conversation = body.join("\n");
  const room = DIGEST_MAX_CHARS - header.length - 200;
  if (conversation.length > room) {
    // On garde le début (l'accueil, la météo) et surtout la fin (le bilan).
    const keepStart = Math.floor(room * 0.3);
    conversation = `${conversation.slice(0, keepStart)}\n[…]\n${conversation.slice(conversation.length - (room - keepStart))}`;
  }
  return `${header}\n\nConversation :\n${conversation}`;
}

/** Note du parent envoyée à la banque profil. */
export function parentNoteDigest(note: string, at: Date): string {
  return `Note du parent, le ${formatDateFr(quebecDate(at))} : ${note.replace(/\s+/g, " ").trim()}`;
}

/**
 * Nouvelle année scolaire : la banque de l'année commence avec les notions de l'année d'avant
 * qui n'étaient pas maîtrisées (calculé par le code).
 */
export function yearSeedDigest(previous: { label: string; niveau: string }, notMastered: readonly { titre: string; niveau: string }[]): string | null {
  if (notMastered.length === 0) return null;
  return [
    `Fin de l'année scolaire ${previous.label} (${previous.niveau}) : notions pas encore maîtrisées selon les réponses vérifiées par le code.`,
    ...notMastered.map((n) => `- ${n.titre} : ${n.niveau.toLowerCase()}.`),
  ].join("\n");
}
