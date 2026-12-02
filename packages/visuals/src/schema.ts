import { z } from "zod";
import { polygonProblem, QUAD_FIGURES, QUAD_VARIANTS } from "./geometry";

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

// ------------------------------------------------------------------ géométrie (2 décembre 2026)

export const QUAD_MARKS = ["prolonger", "paralleles", "angles_droits", "cotes_egaux"] as const;

/**
 * Quadrilatère dessiné par le code (PDA, géométrie C.5 à C.7) : le prof choisit la figure et les
 * marques ; le code sait quels côtés sont parallèles, quels angles sont droits et quels côtés ont
 * la même longueur (`geometry.ts`), et les marque lui-même.
 */
export const Quadrilatere = z.strictObject({
  type: z.literal("quadrilatere"),
  figure: z.enum(QUAD_FIGURES),
  /** 0 : la forme classique ; 1 : une autre forme ; 2 : penchée ou tournée. */
  variante: z.number().int().min(0).max(QUAD_VARIANTS - 1).default(0),
  /** prolonger : côtés prolongés en pointillé ; paralleles : chaque paire en couleur ; angles_droits ; cotes_egaux. */
  marques: z
    .array(z.enum(QUAD_MARKS))
    .max(QUAD_MARKS.length)
    .default([])
    .refine((m) => new Set(m).size === m.length, "marques en double"),
  /** Nom écrit sous la figure. */
  montrerNom: z.boolean().default(false),
});

/** Coordonnée du dessin libre : une case du quadrillage (0 à 20 de gauche à droite, 0 à 14 de haut en bas). */
const GridX = z.number().int().min(0).max(20);
const GridY = z.number().int().min(0).max(14);
const GridPoint = z.tuple([GridX, GridY]);
export const DRAWING_COLORS = ["bleu", "orange", "jaune", "vert", "noir"] as const;
const DrawingColor = z.enum(DRAWING_COLORS).default("noir");
/** Texte court du dessin : lettres, chiffres, ponctuation simple (notation québécoise : « 3,5 », « 2,50 $ »). */
const DrawingText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[\p{L}\p{N} '’,.;:!?%$/+=×÷−()°«»-]+$/u, "lettres, chiffres et ponctuation simple seulement");

/**
 * Dessin libre (demande du parent, 2 décembre 2026) : quand aucun visuel du catalogue ne convient,
 * le prof compose un schéma avec des formes simples sur un quadrillage. Le code le valide et le
 * dessine ; pour chaque polygone, il calcule ce qu'il est vraiment (côtés parallèles, angles
 * droits) et le dit au prof. Chaque forme est une étape.
 */
export const Dessin = z.strictObject({
  type: z.literal("dessin"),
  titre: DrawingText(40).optional(),
  /** Quadrillage visible (aide à compter, mesurer, comparer). */
  quadrillage: z.boolean().default(false),
  formes: z
    .array(
      z.discriminatedUnion("forme", [
        z
          .strictObject({
            forme: z.literal("polygone"),
            points: z.array(GridPoint).min(3).max(8),
            couleur: DrawingColor,
            rempli: z.boolean().default(false),
            etiquette: DrawingText(30).optional(),
          })
          .superRefine((p, ctx) => {
            const problem = polygonProblem(p.points);
            if (problem !== null) ctx.addIssue({ code: "custom", message: problem });
          }),
        z
          .strictObject({
            forme: z.literal("segment"),
            de: GridPoint,
            a: GridPoint,
            couleur: DrawingColor,
            pointille: z.boolean().default(false),
            /** Une flèche au bout `a`. */
            fleche: z.boolean().default(false),
            etiquette: DrawingText(30).optional(),
          })
          .refine((s) => s.de[0] !== s.a[0] || s.de[1] !== s.a[1], "segment de longueur nulle"),
        z.strictObject({
          forme: z.literal("cercle"),
          centre: GridPoint,
          rayon: z.number().int().min(1).max(7),
          couleur: DrawingColor,
          rempli: z.boolean().default(false),
          etiquette: DrawingText(30).optional(),
        }),
        z.strictObject({
          forme: z.literal("point"),
          a: GridPoint,
          couleur: DrawingColor,
          etiquette: DrawingText(30).optional(),
        }),
        z.strictObject({
          forme: z.literal("texte"),
          a: GridPoint,
          texte: DrawingText(30),
          couleur: DrawingColor,
          taille: z.enum(["petit", "moyen", "grand"]).default("moyen"),
        }),
      ]),
    )
    .min(1)
    .max(20),
});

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
  Quadrilatere,
  Dessin,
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
  "quadrilatere",
  "dessin",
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
  quadrilatere:
    "un quadrilatère dessiné par le code : carre, rectangle, losange, parallelogramme, trapeze ou quelconque, variante 0 (droite), 1 (autre forme) ou 2 (penchée ou tournée) ; marques calculées par le code : prolonger (côtés prolongés en pointillé : les parallèles ne se croisent jamais), paralleles (chaque paire en couleur, avec des flèches), angles_droits, cotes_egaux ; montrerNom écrit son nom",
  dessin:
    "dessin libre, quand aucun autre visuel ne convient (n'importe quelle matière) : des formes sur un quadrillage de 0 à 20 (gauche à droite) et 0 à 14 (haut en bas), coordonnées entières : polygone (3 à 8 sommets), segment (flèche, pointillé), cercle, point, texte court ; couleurs bleu, orange, jaune, vert, noir ; étiquettes courtes. Le code dit ce que sont vraiment tes polygones",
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
  z
    .strictObject({
      kind: z.literal("toucher_figure"),
      /** Le quadrilatère à toucher, sans marques ni nom (rien de la réponse). */
      visuel: Quadrilatere,
      /** Ce qu'on touche : les côtés ou les angles. */
      cible: z.enum(["cotes", "angles"]),
    })
    .refine((t) => t.visuel.marques.length === 0 && !t.visuel.montrerNom, "la figure à toucher ne montre ni marques ni nom"),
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
