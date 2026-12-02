import { describePolygon, describeQuadFacts, figureFacts, type Manipulation, QUAD_NAMES, type QuadFigure, type VisualSpec } from "@mon-prof/visuals";
import type { SessionState } from "./state";

/**
 * Ce que le code calcule d'une figure au tableau (côtés parallèles, angles droits, nom juste) :
 * le prof s'appuie là-dessus au lieu de deviner (règle 4). Null pour les autres visuels.
 */
export function visualFacts(visual: VisualSpec): string | null {
  if (visual.type === "quadrilatere") return describeQuadFacts(figureFacts(visual.figure, visual.variante));
  if (visual.type === "dessin") {
    const polygons = visual.formes.flatMap((f) =>
      f.forme === "polygone"
        ? [`${f.etiquette !== undefined ? `« ${f.etiquette} »` : `polygone ${f.couleur}`} : ${describePolygon(f.points)}`]
        : [],
    );
    return polygons.length > 0 ? polygons.join(" ") : null;
  }
  return null;
}

/** La figure de géométrie d'un exercice (à toucher ou à nommer), ou null. */
export function exerciseFigure(ex: { manipulation?: Manipulation | null; illustration?: VisualSpec | null }): QuadFigure | null {
  if (ex.manipulation?.kind === "toucher_figure") return ex.manipulation.visuel.figure;
  if (ex.illustration?.type === "quadrilatere") return ex.illustration.figure;
  return null;
}

/** Ce que l'enfant fait avec la figure, par objectif (PDA, géométrie C). */
const GEOMETRY_TASKS: Record<string, string> = {
  "ma.geometrie.geometrie.C.5": "côtés parallèles ou perpendiculaires",
  "ma.geometrie.geometrie.C.6": "angles",
  "ma.geometrie.geometrie.C.7": "nommer",
};

/** Ligne de l'état du moment : les figures déjà réussies ; c'est le prof qui choisit la suivante. */
export function renderSucceededFigures(state: SessionState): string | null {
  if (state.figuresReussies.length === 0) return null;
  const byTask = new Map<string, string[]>();
  for (const { objectif, figure } of state.figuresReussies) {
    const task = GEOMETRY_TASKS[objectif] ?? objectif;
    const names = byTask.get(task) ?? [];
    if (!names.includes(QUAD_NAMES[figure])) names.push(QUAD_NAMES[figure]);
    byTask.set(task, names);
  }
  const list = [...byTask].map(([task, names]) => `${names.join(", ")} (${task})`).join(" ; ");
  return `- Géométrie, figures réussies cette séance : ${list}. Il les connaît : ne les repose pas. C'est toi qui choisis la suite : une autre figure (paramètre figure de proposer_exercice), une autre tâche ou une autre notion.`;
}
