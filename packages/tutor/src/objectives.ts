import type { Objective } from "@mon-prof/curriculum";
import { type Matiere, normalizeText } from "./state";

/**
 * Recherche dans le catalogue des objectifs validés de l'année (outil `chercher_objectifs`)
 * et vérification des identifiants que le modèle propose. Le modèle propose, le code vérifie :
 * un identifiant absent du catalogue n'est jamais accepté.
 */

const STOPWORDS = new Set(
  "a au aux avec ce ces d dans de des du en et il ils l la le les leur lui ma mes mon ne ou par pas pour qu que qui s sa se ses son sur ta te tes ton tu un une y est sont".split(
    " ",
  ),
);

function tokens(text: string): string[] {
  return normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map(stem);
}

/** Racine grossière : retire le pluriel et quelques finales courantes (« fractions » → « fraction »). */
function stem(token: string): string {
  if (token.length > 4 && (token.endsWith("s") || token.endsWith("x"))) return token.slice(0, -1);
  return token;
}

export interface ObjectiveMatch {
  objective: Objective;
  score: number;
}

/** Objectifs les plus proches des mots-clés, dans la matière demandée. */
export function searchObjectives(
  catalog: readonly Objective[],
  matiere: Matiere,
  query: string,
  limit = 8,
): ObjectiveMatch[] {
  const wanted = [...new Set(tokens(query))];
  if (wanted.length === 0) return [];
  const matches: ObjectiveMatch[] = [];
  for (const objective of catalog) {
    if (objective.matiere !== matiere) continue;
    const own = new Set(tokens(`${objective.enonce} ${objective.termes.join(" ")}`));
    const around = new Set(tokens(`${objective.contexte.join(" ")} ${objective.tableau} ${objective.domaine}`));
    let score = 0;
    for (const w of wanted) {
      if (own.has(w)) score += 3;
      else if (around.has(w)) score += 1.5;
      else if (w.length >= 5 && [...own].some((t) => t.startsWith(w) || (t.length >= 5 && w.startsWith(t)))) {
        score += 1;
      }
    }
    if (score > 0) matches.push({ objective, score });
  }
  return matches.sort((a, b) => b.score - a.score || a.objective.page - b.objective.page).slice(0, limit);
}

export interface ResolvedObjectives {
  found: Objective[];
  /** Identifiants absents du catalogue validé de l'année. */
  unknown: string[];
  /** Identifiants d'une autre matière que celle demandée. */
  wrongSubject: string[];
}

export function resolveObjectives(
  catalog: readonly Objective[],
  ids: readonly string[],
  matiere: Matiere,
): ResolvedObjectives {
  const byId = new Map(catalog.map((o) => [o.id, o]));
  const result: ResolvedObjectives = { found: [], unknown: [], wrongSubject: [] };
  for (const id of new Set(ids)) {
    const objective = byId.get(id);
    if (objective === undefined) result.unknown.push(id);
    else if (objective.matiere !== matiere) result.wrongSubject.push(id);
    else result.found.push(objective);
  }
  return result;
}

const STATUS_SHORT: Record<string, string> = {
  appropriation: "appropriation (nouveau : il l'apprend cette année)",
  consolidation: "consolidation",
  appropriation_et_consolidation: "appropriation et consolidation la même année",
  reutilisation: "réutilisation (déjà vu, il le réutilise)",
  avec_intervention: "avec intervention (il l'apprend avec l'aide de l'enseignant)",
  seul_fin_annee: "seul à la fin de l'année",
};

/** Une ligne par objectif : identifiant, contexte, énoncé officiel, page et statut de l'année. */
export function renderObjective(o: Objective): string {
  const path = [...o.contexte, o.enonce].join(" › ");
  const status = STATUS_SHORT[o.statut] ?? o.statut;
  return `- [${o.id}] ${path} (${o.tableau}, p. ${o.page} ; statut cette année : ${status})`;
}

/** Version courte pour l'outil de recherche (moins de texte à lire pour le modèle). */
export function summarizeObjective(o: Objective): { id: string; enonce: string; statut: string } {
  return {
    id: o.id,
    enonce: [...o.contexte.slice(-2), o.enonce].join(" › "),
    statut: STATUS_SHORT[o.statut] ?? o.statut,
  };
}
