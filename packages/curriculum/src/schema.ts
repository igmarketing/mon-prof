import { z } from "zod";

// Schémas des fichiers du programme (curriculum/). Toute donnée lue d'un fichier YAML passe par ici.

export const GRADES = ["1re", "2e", "3e", "4e", "5e", "6e"] as const;
export const Grade = z.enum(GRADES);
export type Grade = z.infer<typeof Grade>;

/** État de la relecture par le parent, pour une année. Seul « valide » est utilisé avec les enfants. */
export const ValidationState = z.enum(["a_valider", "valide"]);
export type ValidationState = z.infer<typeof ValidationState>;
export const Validation = z.partialRecord(Grade, ValidationState);

const Id = z.string().regex(/^[a-z]{2}\.[a-z0-9-]+(\.[a-z0-9-]+)*(\.[A-Za-z0-9-]+)*$/, "identifiant mal formé");
const Page = z.number().int().positive();
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/, "empreinte SHA-256 attendue");
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date AAAA-MM-JJ attendue");
const NonEmpty = z.string().trim().min(1);
const Notes = z.record(z.string().regex(/^\d+$/), NonEmpty);

// ------------------------------------------------------------------ sources.yaml

export const SourceDocument = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  type: z.enum(["pdf", "web"]),
  titre: NonEmpty,
  editeur: NonEmpty,
  version: NonEmpty,
  url: z.url(),
  fichier_local: z.string().endsWith(".pdf").optional(),
  pages: Page.optional(),
  sha256: Sha256.optional(),
  consulte_le: IsoDate,
  note: NonEmpty.optional(),
});
export type SourceDocument = z.infer<typeof SourceDocument>;

export const Legend = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  document: NonEmpty,
  page: Page,
  statuts: z
    .array(z.strictObject({ statut: z.string().regex(/^[a-z_]+$/), symbole: NonEmpty, texte: NonEmpty, page: Page.optional() }))
    .min(1),
  competences: z.array(z.strictObject({ code: NonEmpty, texte: NonEmpty })).optional(),
  precisions: z.array(z.strictObject({ page: Page, texte: NonEmpty })).optional(),
});
export type Legend = z.infer<typeof Legend>;

export const SourcesFile = z
  .strictObject({ documents: z.array(SourceDocument).min(1), legendes: z.array(Legend).min(1) })
  .superRefine((s, ctx) => {
    for (const d of s.documents) {
      if (d.type === "pdf" && (!d.sha256 || !d.pages || !d.fichier_local)) {
        ctx.addIssue({ code: "custom", message: `${d.id} : un PDF doit avoir sha256, pages et fichier_local` });
      }
    }
  });
export type SourcesFile = z.infer<typeof SourcesFile>;

// ------------------------------------------------------------------ tableaux par année (progression)

const Numero = z.string().regex(/^([A-Z]|\d+)(\.(\d+|[a-z]))*$/, "numéro mal formé");

export const FrenchStatus = z.enum(["appropriation", "consolidation", "appropriation_et_consolidation", "reutilisation"]);
export const Competence = z.enum(["O", "L", "É"]);

export const FrenchElement = z.strictObject({
  id: Id,
  sous_domaine: NonEmpty.optional(),
  tableau: NonEmpty,
  numero: Numero,
  /** Citation exacte du programme, exemples officiels compris. */
  enonce: NonEmpty,
  /** Termes en gras dans le document (métalangage). */
  termes: z.array(NonEmpty).optional(),
  notes: z.array(z.string().regex(/^\d+$/)).optional(),
  page: Page,
  progression: z
    .partialRecord(Grade, z.strictObject({ statut: FrenchStatus, competences: z.array(Competence).min(1).optional() }))
    .optional(),
});
export type FrenchElement = z.infer<typeof FrenchElement>;

export const FrenchProgressionFile = z.strictObject({
  type: z.literal("progression"),
  matiere: z.literal("francais"),
  document: NonEmpty,
  legende: NonEmpty,
  domaine: NonEmpty,
  validation: Validation,
  notes: Notes.optional(),
  elements: z.array(FrenchElement).min(1),
});
export type FrenchProgressionFile = z.infer<typeof FrenchProgressionFile>;

export const MathStatus = z.enum(["avec_intervention", "seul_fin_annee", "reutilisation"]);

export const MathElement = z
  .strictObject({
    id: Id,
    domaine: NonEmpty,
    tableau: NonEmpty,
    /** Absent pour les blocs « Vocabulaire / Symboles ». */
    genre: z.literal("vocabulaire").optional(),
    section: z.string().regex(/^[A-Z]$/).optional(),
    numero: Numero.optional(),
    enonce: NonEmpty.optional(),
    bornes_par_cycle: z.partialRecord(z.enum(["1er", "2e", "3e"]), NonEmpty).optional(),
    vocabulaire: z.array(NonEmpty).optional(),
    symboles: z.array(NonEmpty).optional(),
    notes: z.array(z.string().regex(/^\d+$/)).optional(),
    page: Page,
    progression: z.partialRecord(Grade, MathStatus).optional(),
  })
  .superRefine((e, ctx) => {
    if (e.genre === "vocabulaire") {
      if (!e.vocabulaire?.length && !e.symboles?.length) {
        ctx.addIssue({ code: "custom", message: `${e.id} : bloc de vocabulaire vide` });
      }
    } else if (!e.numero || !e.enonce) {
      ctx.addIssue({ code: "custom", message: `${e.id} : numero et enonce requis` });
    }
  });
export type MathElement = z.infer<typeof MathElement>;

export const MathProgressionFile = z.strictObject({
  type: z.literal("progression"),
  matiere: z.literal("mathematique"),
  document: NonEmpty,
  legende: NonEmpty,
  validation: Validation,
  notes: Notes.optional(),
  elements: z.array(MathElement).min(1),
});
export type MathProgressionFile = z.infer<typeof MathProgressionFile>;

// ------------------------------------------------------------------ annexe 8 : verbes et temps

/** Valeur d'une case : année(s) où le temps est associé ; null = case grise (non enseigné). */
const VerbCell = z.enum(["3e", "3e-4e", "4e", "5e", "6e"]).nullable();

export const VerbTenseFile = z
  .strictObject({
    type: z.literal("verbes-temps"),
    document: NonEmpty,
    page: Page,
    titre: NonEmpty,
    validation: Validation,
    colonnes: z.array(z.strictObject({ cle: z.string().regex(/^[a-z-]+$/), temps: z.array(NonEmpty).min(1) })).min(1),
    verbes: z.array(z.strictObject({ verbe: NonEmpty, annees: z.record(z.string(), VerbCell) })).min(1),
  })
  .superRefine((f, ctx) => {
    const keys = f.colonnes.map((c) => c.cle).sort().join(",");
    for (const v of f.verbes) {
      if (Object.keys(v.annees).sort().join(",") !== keys) {
        ctx.addIssue({ code: "custom", message: `${v.verbe} : colonnes différentes de « colonnes »` });
      }
    }
  });
export type VerbTenseFile = z.infer<typeof VerbTenseFile>;

// ------------------------------------------------------------------ liste orthographique

export const WordEntry = z.strictObject({
  mot: NonEmpty,
  classe: NonEmpty,
  genre: z.enum(["masculin", "féminin", "épicène"]).optional(),
  nombre: z.enum(["singulier", "pluriel", "invariable"]).optional(),
  /** Graphie rectifiée (rectifications orthographiques). */
  ro: z.literal(true).optional(),
});
export type WordEntry = z.infer<typeof WordEntry>;

export const SpellingListFile = z.strictObject({
  type: z.literal("liste-orthographique"),
  document: NonEmpty,
  validation: Validation,
  annees: z.partialRecord(
    Grade,
    z.strictObject({
      liste_meq: z.string().regex(/^MEQ_LISTE_PRIMAIRE_0[1-6]$/),
      page_programme: Page,
      mots_prescrits: z.number().int().positive(),
      url: z.url(),
      consulte_le: IsoDate,
      nombre_entrees: z.number().int().positive(),
      sha256_canonique: Sha256,
      entrees: z.array(WordEntry).min(1),
    }),
  ),
});
export type SpellingListFile = z.infer<typeof SpellingListFile>;

// ------------------------------------------------------------------ formes conjuguées (Usito)

/** Clés des temps : chaque temps simple et son temps composé, rattachés à une colonne de l'annexe 8. */
export const CONJUGATION_TENSES = [
  "indicatif-present",
  "indicatif-passe-compose",
  "indicatif-imparfait",
  "indicatif-plus-que-parfait",
  "indicatif-futur-simple",
  "indicatif-futur-anterieur",
  "indicatif-conditionnel-present",
  "indicatif-conditionnel-passe",
] as const;
export const ConjugationTense = z.enum(CONJUGATION_TENSES);
export type ConjugationTense = z.infer<typeof ConjugationTense>;

export const ConjugationFile = z.strictObject({
  type: z.literal("conjugaisons"),
  document: NonEmpty,
  validation: Validation,
  verbes: z
    .array(
      z.strictObject({
        verbe: NonEmpty,
        url: z.url(),
        consulte_le: IsoDate,
        temps: z.partialRecord(
          ConjugationTense,
          z.strictObject({
            colonne: z.string().regex(/^[a-z-]+$/),
            pronoms: z.array(NonEmpty).length(6),
            formes: z.array(NonEmpty).length(6),
          }),
        ),
        participe_passe: z.array(NonEmpty).min(1).max(4),
        sha256_canonique: Sha256,
      }),
    )
    .min(1),
});
export type ConjugationFile = z.infer<typeof ConjugationFile>;
