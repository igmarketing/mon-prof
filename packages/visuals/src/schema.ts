import { z } from "zod";

/**
 * Visuels du tableau, décrits en JSON et validés ici (docs/visuels-interactions.md).
 * Le prof (outil `afficher_visuel`) ou un générateur d'exercices décrit le visuel ;
 * le code vérifie que tout est cohérent, puis le dessine en SVG. Jamais d'image générée par IA.
 */

/** Nombre avec au plus deux décimales (centièmes : borne du 2e cycle). */
const Decimal2 = z
  .number()
  .finite()
  .refine((x) => Math.abs(x * 100 - Math.round(x * 100)) < 1e-9, "au plus deux décimales (centièmes)");

const Natural = (max: number) => z.number().int().min(0).max(max);

/** Deux cadres de dix par groupe au plus : de quoi montrer un fait d'addition jusqu'à 20. */
export const CadresDix = z.strictObject({
  type: z.literal("cadres_dix"),
  groupes: z
    .array(
      z.strictObject({
        nombre: Natural(20),
        /** Couleur du groupe : « a » (bleu) ou « b » (orange). */
        couleur: z.enum(["a", "b"]),
        /** Jetons barrés (soustraction : on enlève). */
        barres: Natural(20).default(0),
      }),
    )
    .min(1)
    .max(2),
});

export const DroiteNumerique = z
  .strictObject({
    type: z.literal("droite_numerique"),
    min: Decimal2,
    max: Decimal2,
    /** Écart entre deux graduations. */
    pas: Decimal2.refine((x) => x > 0, "pas plus grand que 0"),
    /** Une étiquette toutes les n graduations (1 = chaque graduation). */
    etiquetteChaque: z.number().int().min(1).max(10).default(1),
    points: z
      .array(z.strictObject({ valeur: Decimal2, etiquette: z.string().trim().max(12).optional() }))
      .max(4)
      .default([]),
    bonds: z
      .array(z.strictObject({ de: Decimal2, a: Decimal2, etiquette: z.string().trim().max(8).optional() }))
      .max(6)
      .default([]),
  })
  .superRefine((d, ctx) => {
    if (d.max <= d.min) ctx.addIssue({ code: "custom", message: "max doit dépasser min" });
    const ticks = Math.round((d.max - d.min) / d.pas);
    if (ticks > 40) ctx.addIssue({ code: "custom", message: "au plus 40 graduations" });
    if (Math.abs(ticks * d.pas - (d.max - d.min)) > 1e-9) {
      ctx.addIssue({ code: "custom", message: "max − min doit être un multiple du pas" });
    }
    const inside = (v: number) => v >= d.min - 1e-9 && v <= d.max + 1e-9;
    for (const p of d.points) if (!inside(p.valeur)) ctx.addIssue({ code: "custom", message: `point ${p.valeur} hors de la droite` });
    for (const b of d.bonds) {
      if (!inside(b.de) || !inside(b.a)) ctx.addIssue({ code: "custom", message: `bond ${b.de} → ${b.a} hors de la droite` });
    }
  });

/** Blocs base 10 : cubes (milliers), plaques (centaines), bâtonnets (dizaines), petits cubes (unités). */
export const BlocsBase10 = z.strictObject({
  type: z.literal("blocs_base10"),
  nombre: Natural(9999),
});

/** Tableau de numération, des dizaines de mille aux centièmes ; une à trois lignes (pour comparer). */
export const TableauNumeration = z.strictObject({
  type: z.literal("tableau_numeration"),
  nombres: z
    .array(Decimal2.refine((x) => x >= 0 && x < 100_000, "nombre de 0 à 99 999,99"))
    .min(1)
    .max(3),
});

/** Addition ou soustraction posée en colonnes (naturels ou décimaux jusqu'aux centièmes). */
export const OperationPosee = z
  .strictObject({
    type: z.literal("operation_posee"),
    operation: z.enum(["+", "-"]),
    termes: z.tuple([Decimal2, Decimal2]),
    /** Résultat montré ou remplacé par des cases vides. */
    montrerResultat: z.boolean().default(false),
    /** Retenues (addition) et emprunts (soustraction) montrés. */
    montrerRetenues: z.boolean().default(false),
  })
  .superRefine((o, ctx) => {
    const [a, b] = o.termes;
    if (a < 0 || b < 0 || a >= 100_000 || b >= 100_000) ctx.addIssue({ code: "custom", message: "termes de 0 à 99 999,99" });
    if (o.operation === "-" && b > a) ctx.addIssue({ code: "custom", message: "soustraction : le résultat doit être positif" });
  });

/** Disposition rectangulaire (rangées de points) : multiplication et division. */
export const DispositionRectangulaire = z.strictObject({
  type: z.literal("disposition_rectangulaire"),
  rangees: z.number().int().min(1).max(10),
  colonnes: z.number().int().min(1).max(10),
});

export const FractionForme = z
  .strictObject({
    type: z.literal("fraction_forme"),
    forme: z.enum(["rectangle", "cercle"]),
    parts: z.number().int().min(1).max(12),
    colorees: z.number().int().min(0),
    /** Fraction écrite sous la forme (sinon, l'enfant la trouve). */
    montrerFraction: z.boolean().default(false),
  })
  .refine((f) => f.colorees <= f.parts, "pas plus de parts colorées que de parts");

/** Collection d'objets dont certains sont colorés (fraction d'un groupe). */
export const FractionCollection = z
  .strictObject({
    type: z.literal("fraction_collection"),
    total: z.number().int().min(1).max(20),
    colores: z.number().int().min(0),
    objet: z.enum(["rond", "carre", "etoile", "coeur"]).default("rond"),
  })
  .refine((f) => f.colores <= f.total, "pas plus d'objets colorés que d'objets");

/** Grille de cent cases : dixièmes et centièmes. */
export const GrilleCent = z.strictObject({
  type: z.literal("grille_cent"),
  colorees: Natural(100),
});

/** Suite de nombres en cases ; `null` = case à trouver. */
export const Suite = z
  .strictObject({
    type: z.literal("suite"),
    termes: z.array(Decimal2.nullable()).min(3).max(8),
    /** Écart écrit sur les flèches entre deux termes connus. */
    montrerEcarts: z.boolean().default(false),
  })
  .refine((s) => s.termes.filter((t) => t !== null).length >= 3, "au moins 3 termes connus");

// ------------------------------------------------------------------ français (phase 4, étape 3)

/** Texte court autour d'un mot : lettres, apostrophes, espaces, traits d'union, soulignés (« ___ » = mot à trouver). */
const FrenchLabel = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[\p{L}'’ _,/-]*$/u, "lettres, apostrophes, espaces, traits d'union et soulignés seulement");

/** Texte en français : lettres, apostrophes, traits d'union, espaces. */
const FrenchText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[\p{L}'’ -]+$/u, "lettres, apostrophes, traits d'union et espaces seulement");

export const WORD_CLASSES = ["nom", "adjectif", "verbe", "adverbe", "déterminant", "pronom"] as const;

/** Un mot à ranger dans la boîte de sa classe. */
export const BoitesClasses = z
  .strictObject({
    type: z.literal("boites_classes"),
    mot: FrenchText(30),
    boites: z.array(z.enum(WORD_CLASSES)).min(2).max(4),
    /** Boîte où le mot est déjà rangé (correction), ou null. */
    rangeDans: z.number().int().min(0).nullable().default(null),
  })
  .refine((b) => b.rangeDans === null || b.rangeDans < b.boites.length, "boîte inexistante")
  .refine((b) => new Set(b.boites).size === b.boites.length, "boîtes en double");

/** Un mot sur une étiquette, avec un mot avant ou après (ex. « ___ chapeau ») et une partie surlignée. */
export const EtiquetteMot = z
  .strictObject({
    type: z.literal("etiquette_mot"),
    avant: FrenchLabel(20).optional(),
    mot: FrenchText(30),
    apres: FrenchLabel(20).optional(),
    /** Lettres surlignées dans le mot (ex. la finale « eau »). */
    surligne: z.strictObject({ debut: z.number().int().min(0), fin: z.number().int().min(1) }).optional(),
  })
  .refine((e) => e.surligne === undefined || (e.surligne.debut < e.surligne.fin && e.surligne.fin <= e.mot.length), "lettres surlignées hors du mot");

/** Cases de lettres : lettre montrée ou case vide (dictée, mot à compléter). */
export const MotATrous = z.strictObject({
  type: z.literal("mot_a_trous"),
  cases: z
    .array(z.string().regex(/^[\p{L}'’-]$/u, "une lettre par case").nullable())
    .min(1)
    .max(20),
});

/** Tableau de conjugaison d'un temps : pronoms et formes, case à trouver vide. */
export const TableauConjugaison = z.strictObject({
  type: z.literal("tableau_conjugaison"),
  verbe: FrenchText(20),
  temps: FrenchLabel(40).pipe(z.string().min(1)),
  lignes: z
    .array(
      z.strictObject({
        pronom: FrenchLabel(12).pipe(z.string().min(1)),
        forme: FrenchText(30).nullable(),
        surligne: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(6),
});

/** Chaîne d'accords : flèches du donneur (nom) vers ses receveurs (déterminant, adjectif). */
export const ChaineAccords = z
  .strictObject({
    type: z.literal("chaine_accords"),
    mots: z
      .array(
        z.strictObject({
          texte: FrenchLabel(25).pipe(z.string().min(1)),
          role: z.enum(["donneur", "receveur", "autre"]),
        }),
      )
      .min(2)
      .max(6),
    /** Genre et nombre transmis (ex. « masculin pluriel »). */
    trait: FrenchLabel(30).optional(),
  })
  .refine((c) => c.mots.filter((m) => m.role === "donneur").length === 1, "un seul donneur")
  .refine((c) => c.mots.some((m) => m.role === "receveur"), "au moins un receveur");

export const VisualSpec = z.discriminatedUnion("type", [
  CadresDix,
  DroiteNumerique,
  BlocsBase10,
  TableauNumeration,
  OperationPosee,
  DispositionRectangulaire,
  FractionForme,
  FractionCollection,
  GrilleCent,
  Suite,
  BoitesClasses,
  EtiquetteMot,
  MotATrous,
  TableauConjugaison,
  ChaineAccords,
]);
export type VisualSpec = z.infer<typeof VisualSpec>;
export type VisualSpecInput = z.input<typeof VisualSpec>;
export type VisualType = VisualSpec["type"];

export const VISUAL_TYPES: VisualType[] = [
  "cadres_dix",
  "droite_numerique",
  "blocs_base10",
  "tableau_numeration",
  "operation_posee",
  "disposition_rectangulaire",
  "fraction_forme",
  "fraction_collection",
  "grille_cent",
  "suite",
  "boites_classes",
  "etiquette_mot",
  "mot_a_trous",
  "tableau_conjugaison",
  "chaine_accords",
];

/** Ce que chaque visuel montre, pour le prof (consignes et description de l'outil). */
export const VISUAL_DESCRIPTIONS: Record<VisualType, string> = {
  cadres_dix: "jetons dans des cadres de dix (faits d'addition et de soustraction jusqu'à 20 ; jetons barrés = on enlève)",
  droite_numerique: "droite numérique graduée, avec des points et des bonds (compter par bonds, situer, arrondir, terme manquant)",
  blocs_base10: "blocs base 10 d'un nombre jusqu'à 9 999 (valeur de position, échanges)",
  tableau_numeration: "tableau de numération, des dizaines de mille aux centièmes, une à trois lignes (lire, décomposer, comparer)",
  operation_posee: "addition ou soustraction posée en colonnes, résultat et retenues cachés ou montrés",
  disposition_rectangulaire: "rangées de points (multiplication et division jusqu'à 10 × 10)",
  fraction_forme: "rectangle ou cercle partagé en parts égales, certaines colorées",
  fraction_collection: "groupe d'objets dont certains sont colorés (fraction d'un groupe)",
  grille_cent: "grille de cent cases, certaines colorées (dixièmes et centièmes)",
  suite: "suite de nombres en cases, avec la case à trouver et, au besoin, les écarts",
  boites_classes: "un mot et des boîtes de classes (nom, adjectif, verbe…) où le ranger",
  etiquette_mot: "un mot sur une étiquette, avec un mot avant ou après (« ___ chapeau ») et des lettres surlignées (ex. une finale)",
  mot_a_trous: "les lettres d'un mot en cases, certaines vides (orthographe, dictée)",
  tableau_conjugaison: "tableau d'un temps de conjugaison (pronoms et formes), case à trouver vide, ligne surlignée",
  chaine_accords: "groupe de mots avec des flèches du nom (donneur) vers le déterminant et l'adjectif (receveurs), et le genre et le nombre transmis",
};

/** Valide une description de visuel ; rend le visuel ou les erreurs lisibles. */
export function parseVisual(value: unknown): { ok: true; visual: VisualSpec } | { ok: false; error: string } {
  const parsed = VisualSpec.safeParse(value);
  if (parsed.success) return { ok: true, visual: parsed.data };
  return {
    ok: false,
    error: parsed.error.issues.map((i) => `${i.path.join(".") || "visuel"} : ${i.message}`).join(" ; "),
  };
}

// ------------------------------------------------------------------ manipulations (phase 4, étape 4)

/**
 * Ce que l'enfant manipule au tableau pour répondre : colorier des parts, placer un nombre sur
 * une droite, construire un nombre avec des blocs, ranger un mot dans sa boîte, toucher des mots.
 * Jamais la réponse : le code la garde et vérifie ce que l'enfant envoie.
 */
export const Manipulation = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("colorier"),
    /** Forme, collection ou grille à colorier, d'abord vide. */
    visuel: z.union([FractionForme, FractionCollection, GrilleCent]),
  }),
  z.strictObject({
    kind: z.literal("placer"),
    /** Droite graduée sans points ni bonds. */
    visuel: DroiteNumerique,
  }),
  z.strictObject({
    kind: z.literal("construire"),
    /** Positions offertes (2 : dizaines et unités … 4 : jusqu'aux milliers). */
    chiffres: z.number().int().min(1).max(4),
  }),
  z.strictObject({
    kind: z.literal("ranger"),
    mot: FrenchText(30),
    boites: z.array(z.enum(WORD_CLASSES)).min(2).max(4),
  }),
  z
    .strictObject({
      kind: z.literal("toucher"),
      mots: z.array(FrenchLabel(25).pipe(z.string().min(1))).min(2).max(6),
      /** Le nom (donneur), montré en bleu. */
      donneur: z.number().int().min(0),
    })
    .refine((t) => t.donneur < t.mots.length, "donneur hors des mots"),
]);
export type Manipulation = z.infer<typeof Manipulation>;
export type ManipulationInput = z.input<typeof Manipulation>;

export function parseManipulation(value: unknown): { ok: true; manipulation: Manipulation } | { ok: false; error: string } {
  const parsed = Manipulation.safeParse(value);
  if (parsed.success) return { ok: true, manipulation: parsed.data };
  return {
    ok: false,
    error: parsed.error.issues.map((i) => `${i.path.join(".") || "manipulation"} : ${i.message}`).join(" ; "),
  };
}
