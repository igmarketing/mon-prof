import { figureFacts } from "./geometry";
import { columnLayout, placesFor } from "./layout";
import type { VisualSpec, VisualType } from "./schema";

/**
 * Étapes d'animation (phase 4, étape 4). Un visuel peut apparaître morceau par morceau, au
 * rythme de la voix : le prof place `<etape/>` dans sa phrase, et au mot qui suit, l'étape
 * suivante apparaît. Le code décide ce qu'est une étape pour chaque type de visuel ; sans
 * étape (ou en fin de phrase), tout est montré.
 */

/** Positions des blocs base 10 présentes dans un nombre (0 : milliers … 3 : unités), dans l'ordre. */
export function blockPlaces(nombre: number): number[] {
  const counts = [Math.floor(nombre / 1000), Math.floor(nombre / 100) % 10, Math.floor(nombre / 10) % 10, nombre % 10];
  return counts.flatMap((c, i) => (c > 0 ? [i] : []));
}

/** Une partie d'un quadrilatère qui apparaît à son étape. */
export type QuadStepPart = { kind: "prolonger" } | { kind: "paire"; index: number } | { kind: "angles_droits" } | { kind: "cotes_egaux" } | { kind: "nom" };

/**
 * Étapes d'un quadrilatère, dans l'ordre : côtés prolongés, chaque paire de côtés parallèles,
 * angles droits, côtés égaux, nom. Une marque qui n'existe pas sur la figure (un angle droit sur
 * un losange) n'a pas d'étape.
 */
export function quadStepParts(v: Extract<VisualSpec, { type: "quadrilatere" }>): QuadStepPart[] {
  const facts = figureFacts(v.figure, v.variante);
  const parts: QuadStepPart[] = [];
  if (v.marques.includes("prolonger")) parts.push({ kind: "prolonger" });
  if (v.marques.includes("paralleles")) facts.parallelPairs.forEach((_, index) => parts.push({ kind: "paire", index }));
  if (v.marques.includes("angles_droits") && facts.angleKinds.includes("droit")) parts.push({ kind: "angles_droits" });
  if (v.marques.includes("cotes_egaux") && facts.equalSides.length > 0) parts.push({ kind: "cotes_egaux" });
  if (v.montrerNom) parts.push({ kind: "nom" });
  return parts;
}

/** Nombre d'étapes d'un visuel (0 : il s'affiche d'un coup). */
export function visualSteps(v: VisualSpec): number {
  switch (v.type) {
    case "cadres_dix":
      return v.groupes.length + (v.groupes.some((g) => g.barres > 0) ? 1 : 0);
    case "droite_numerique":
      return v.bonds.length;
    case "blocs_base10":
      return blockPlaces(v.nombre).length;
    case "tableau_numeration": {
      const { first, last } = placesFor(v.nombres);
      return last - first + 1;
    }
    case "operation_posee":
      return columnLayout(v.operation, v.termes[0], v.termes[1]).places.length;
    case "disposition_rectangulaire":
      return v.rangees;
    case "fraction_forme":
      return v.colorees;
    case "fraction_collection":
      return v.colores;
    case "grille_cent":
      return Math.ceil(v.colorees / 10);
    case "suite":
      return v.termes.length - 1;
    case "boites_classes":
      return v.rangeDans === null ? 0 : 1;
    case "etiquette_mot":
      return v.surligne ? 1 : 0;
    case "mot_a_trous":
      return v.cases.filter((c) => c !== null).length;
    case "tableau_conjugaison":
      return v.lignes.length;
    case "chaine_accords":
      return v.mots.filter((m) => m.role === "receveur").length + (v.trait ? 1 : 0);
    case "quadrilatere":
      return quadStepParts(v).length;
    case "dessin":
      return v.formes.length;
  }
}

/** Ce qu'est une étape, pour le prof (description de l'outil `afficher_visuel`). */
export const VISUAL_STEPS: Record<VisualType, string> = {
  cadres_dix: "chaque groupe de jetons, puis les jetons barrés",
  droite_numerique: "chaque bond",
  blocs_base10: "les milliers, les centaines, les dizaines, puis les unités",
  tableau_numeration: "chaque colonne, de la plus grande position à la plus petite",
  operation_posee: "chaque colonne, des unités vers la gauche (retenue, puis chiffre du résultat s'il est montré)",
  disposition_rectangulaire: "chaque rangée",
  fraction_forme: "chaque part colorée",
  fraction_collection: "chaque objet coloré",
  grille_cent: "chaque rangée de dix cases colorées",
  suite: "chaque flèche entre deux nombres",
  boites_classes: "le mot va dans sa boîte",
  etiquette_mot: "les lettres surlignées s'allument",
  mot_a_trous: "chaque lettre montrée",
  tableau_conjugaison: "chaque ligne, avec la terminaison en couleur",
  chaine_accords: "chaque flèche du donneur vers un receveur, puis le genre et le nombre",
  quadrilatere: "les côtés prolongés, chaque paire de côtés parallèles, les angles droits, les côtés égaux, puis le nom (seulement les marques demandées)",
  dessin: "chaque forme, dans l'ordre de la liste",
};

/**
 * Radical commun des formes d'un tableau de conjugaison (« aim » pour aime, aimes, aimons…),
 * pour colorer la terminaison ; null si les formes n'en ont pas d'utile (temps composés, verbe irrégulier).
 */
export function conjugationStem(forms: readonly (string | null)[]): string | null {
  const known = forms.filter((f): f is string => f !== null && f !== "");
  if (known.length < 2 || known.some((f) => /\s/.test(f))) return null;
  let stem = known[0] ?? "";
  for (const f of known) {
    while (!f.startsWith(stem)) stem = stem.slice(0, -1);
  }
  return stem.length >= 2 ? stem : null;
}
