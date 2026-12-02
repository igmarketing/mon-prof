import type { Objective } from "./objectives";

/**
 * Thèmes de l'année : des regroupements simples, avec une image, pour que l'enfant puisse
 * choisir d'un clic ce qu'il pratique ou dire ce qu'il voit en classe (demande du parent,
 * 2 décembre 2026 : « le prof doit guider l'enfant et toujours offrir des choix »).
 *
 * Seuls le libellé et l'image sont écrits par nous : chaque thème renvoie aux objectifs
 * officiels par préfixe d'identifiant (le tableau du programme, ou une de ses sections).
 * Un thème sans objectif validé pour l'année n'est pas offert. Des objectifs peuvent rester
 * hors thème (l'oral, le geste d'écriture…) : le prof les trouve avec `chercher_objectifs`.
 */

export interface ThemeDef {
  /** Identifiant court, distinct des identifiants d'objectifs (ex. « fractions »). */
  id: string;
  matiere: "francais" | "mathematique";
  /** Libellé pour l'enfant (court, sans jargon). */
  libelle: string;
  /** Image du bouton (emoji). */
  icone: string;
  /** Préfixes d'identifiants d'objectifs officiels (frontière de segment : « …B » prend « …B.3 », pas « …B3 »). */
  prefixes: readonly string[];
}

export interface Theme extends Omit<ThemeDef, "prefixes"> {
  /** Objectifs validés de l'année qui appartiennent au thème, dans l'ordre du programme. */
  objectifs: Objective[];
}

const SENS = "ma.arithmetique.sens-et-ecriture-des-nombres";
const SENS_OP = "ma.arithmetique.sens-des-operations-sur-des-nombres";
const OPS = "ma.arithmetique.operations-sur-des-nombres";
const ORTHO = "fr.code-graphique.systeme-orthographique";
const PHRASE = "fr.grammaire-phrase";

export const THEMES: readonly ThemeDef[] = [
  // Mathématique (Progression des apprentissages)
  {
    id: "nombres",
    matiere: "mathematique",
    libelle: "Les grands nombres",
    icone: "🔢",
    prefixes: [`${SENS}.A`, `${SENS}.D`, `${OPS}.A.13`, `${OPS}.A.14`],
  },
  {
    id: "additions",
    matiere: "mathematique",
    libelle: "Additions et soustractions",
    icone: "➕",
    prefixes: [`${OPS}.A.1.a`, `${OPS}.A.2`, `${OPS}.A.3.a`, `${OPS}.A.4`, `${OPS}.A.5`, `${SENS_OP}.A.1`, `${SENS_OP}.A.2`, `${SENS_OP}.A.4`],
  },
  {
    id: "multiplications",
    matiere: "mathematique",
    libelle: "Multiplications et divisions",
    icone: "✖️",
    prefixes: [`${OPS}.A.1.b`, `${OPS}.A.3.b`, `${OPS}.A.6`, `${OPS}.A.7`, `${OPS}.A.8`, `${OPS}.A.9`, `${SENS_OP}.A.3`, `${SENS_OP}.A.5`],
  },
  {
    id: "fractions",
    matiere: "mathematique",
    libelle: "Les fractions",
    icone: "🍕",
    prefixes: [`${SENS}.B`, `${SENS_OP}.C`, `${OPS}.B`],
  },
  {
    id: "decimaux",
    matiere: "mathematique",
    libelle: "Les nombres décimaux",
    icone: "💲",
    prefixes: [`${SENS}.C`, `${SENS_OP}.B`, `${OPS}.C`],
  },
  {
    id: "geometrie",
    matiere: "mathematique",
    libelle: "La géométrie",
    icone: "🔷",
    prefixes: ["ma.geometrie"],
  },
  {
    id: "mesure",
    matiere: "mathematique",
    libelle: "La mesure",
    icone: "📏",
    prefixes: ["ma.mesure"],
  },
  {
    id: "statistique",
    matiere: "mathematique",
    libelle: "Diagrammes et hasard",
    icone: "📊",
    prefixes: ["ma.statistique", "ma.probabilite"],
  },
  // Français (programme actualisé)
  {
    id: "orthographe",
    matiere: "francais",
    libelle: "L'orthographe des mots",
    icone: "✏️",
    prefixes: [`${ORTHO}.1`, `${ORTHO}.2`, `${ORTHO}.3`, "fr.code-graphique.connaissance-des-lettres"],
  },
  {
    id: "feminin-pluriel",
    matiere: "francais",
    libelle: "Le féminin et le pluriel",
    icone: "👯",
    prefixes: [`${ORTHO}.4`, `${ORTHO}.5`],
  },
  {
    id: "classes-de-mots",
    matiere: "francais",
    libelle: "Les classes de mots",
    icone: "🏷️",
    prefixes: [`${PHRASE}.classes-de-mots`],
  },
  {
    id: "accords",
    matiere: "francais",
    libelle: "Les accords",
    icone: "🔗",
    prefixes: [`${PHRASE}.accords`],
  },
  {
    id: "conjugaison",
    matiere: "francais",
    libelle: "La conjugaison",
    icone: "⏳",
    prefixes: [`${PHRASE}.conjugaison`],
  },
  {
    id: "phrase",
    matiere: "francais",
    libelle: "La phrase et la ponctuation",
    icone: "🧱",
    prefixes: [`${PHRASE}.phrase`, `${PHRASE}.groupes-syntaxiques`, `${ORTHO}.6`, `${ORTHO}.7`, `${ORTHO}.8`],
  },
  {
    id: "vocabulaire",
    matiere: "francais",
    libelle: "Le vocabulaire",
    icone: "💬",
    prefixes: ["fr.lexique"],
  },
  {
    id: "textes",
    matiere: "francais",
    libelle: "Lire et écrire des textes",
    icone: "📖",
    prefixes: ["fr.grammaire-texte", "fr.genres-formes-supports"],
  },
];

/** L'identifiant commence-t-il par ce préfixe, à une frontière de segment ? */
export function matchesPrefix(objectiveId: string, prefix: string): boolean {
  return objectiveId === prefix || objectiveId.startsWith(`${prefix}.`);
}

/** Thèmes offerts pour un catalogue (objectifs validés de l'année) : ceux qui ont au moins un objectif. */
export function themesForCatalog(catalog: readonly Objective[]): Theme[] {
  const out: Theme[] = [];
  for (const def of THEMES) {
    const objectifs = catalog.filter((o) => o.matiere === def.matiere && def.prefixes.some((p) => matchesPrefix(o.id, p)));
    if (objectifs.length === 0) continue;
    const { prefixes: _prefixes, ...rest } = def;
    out.push({ ...rest, objectifs });
  }
  return out;
}

/** Thèmes auxquels appartient un objectif (souvent un seul). */
export function themeIdsOf(objectiveId: string): string[] {
  return THEMES.filter((t) => t.prefixes.some((p) => matchesPrefix(objectiveId, p))).map((t) => t.id);
}

export function themeDef(id: string): ThemeDef | null {
  return THEMES.find((t) => t.id === id) ?? null;
}
