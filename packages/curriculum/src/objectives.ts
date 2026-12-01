import { parentNumero } from "./checks";
import type { Curriculum } from "./load";
import { fileValidation } from "./query";
import type { Grade } from "./schema";

/**
 * Un objectif du programme tel que le prof le reçoit : l'énoncé officiel, les titres
 * qui le précèdent dans le tableau (sans eux, « par bonds » ne veut rien dire) et le
 * statut de l'année avec le texte de la légende du document.
 */
export interface Objective {
  id: string;
  matiere: "francais" | "mathematique";
  file: string;
  document: string;
  domaine: string;
  tableau: string;
  numero: string | null;
  /** Citation exacte du programme (pour un bloc de vocabulaire : la liste officielle). */
  enonce: string;
  /** Énoncés des titres parents, du plus général au plus proche. */
  contexte: string[];
  /** Termes en gras (français) ou vocabulaire et symboles (mathématique). */
  termes: string[];
  page: number;
  /** Statut pour l'année demandée (ex. « appropriation », « avec_intervention »). */
  statut: string;
  /** Texte de la légende pour ce statut (sources.yaml). */
  statutTexte: string;
  /** Compétences visées (français : O, L, É). */
  competences: string[];
}

/**
 * Objectifs des fichiers validés pour cette année (jamais les données « a_valider »),
 * enrichis de leur contexte. Base du catalogue que le prof peut chercher et citer.
 */
export function objectivesForGrade(c: Curriculum, grade: Grade): Objective[] {
  const legends = new Map(c.sources.legendes.map((l) => [l.id, l]));
  const out: Objective[] = [];
  for (const f of c.files) {
    if (f.kind !== "francais" && f.kind !== "mathematique") continue;
    if (fileValidation(f, grade) !== "valide") continue;
    const legend = legends.get(f.data.legende);
    const legendText = (statut: string) =>
      legend?.statuts.find((s) => s.statut === statut)?.texte ?? statut;

    if (f.kind === "francais") {
      const byNumero = new Map<string, string>();
      for (const e of f.data.elements) {
        byNumero.set(`${e.tableau}|${e.numero}`, e.enonce);
        const cell = e.progression?.[grade];
        if (!cell) continue;
        out.push({
          id: e.id,
          matiere: "francais",
          file: f.path,
          document: f.data.document,
          domaine: e.sous_domaine ? `${f.data.domaine} : ${e.sous_domaine}` : f.data.domaine,
          tableau: e.tableau,
          numero: e.numero,
          enonce: e.enonce,
          contexte: ancestors(e.numero, (n) => byNumero.get(`${e.tableau}|${n}`)),
          termes: e.termes ?? [],
          page: e.page,
          statut: cell.statut,
          statutTexte: legendText(cell.statut),
          competences: cell.competences ?? [],
        });
      }
    } else {
      const byNumero = new Map<string, string>();
      const cycle = CYCLE_OF_GRADE[grade];
      for (const e of f.data.elements) {
        const scope = `${e.domaine}|${e.tableau}`;
        if (e.numero && e.enonce) {
          // En-tête de section avec une borne par cycle (ex. « inférieurs à… », 2e cycle : 100 000).
          const borne = e.bornes_par_cycle?.[cycle];
          byNumero.set(`${scope}|${e.numero}`, borne ? `${e.enonce} (${cycle} cycle : ${borne})` : e.enonce);
        }
        const statut = e.progression?.[grade];
        if (!statut) continue;
        const vocabulaire = [...(e.vocabulaire ?? []), ...(e.symboles ?? [])];
        const enonce =
          e.genre === "vocabulaire"
            ? [
                e.vocabulaire?.length ? `Vocabulaire : ${e.vocabulaire.join(" ; ")}` : null,
                e.symboles?.length ? `Symboles : ${e.symboles.join(" ; ")}` : null,
              ]
                .filter((x) => x !== null)
                .join(". ")
            : (e.enonce ?? "");
        // Un bloc de vocabulaire suit sa section (ex. « A ») : son contexte est l'en-tête de la section.
        const numero = e.numero ?? null;
        const contexte =
          numero !== null
            ? ancestors(numero, (n) => byNumero.get(`${scope}|${n}`))
            : e.section
              ? [byNumero.get(`${scope}|${e.section}`)].filter((x): x is string => x !== undefined)
              : [];
        out.push({
          id: e.id,
          matiere: "mathematique",
          file: f.path,
          document: f.data.document,
          domaine: e.domaine,
          tableau: e.tableau,
          numero,
          enonce,
          contexte,
          termes: vocabulaire,
          page: e.page,
          statut,
          statutTexte: legendText(statut),
          competences: [],
        });
      }
    }
  }
  return out;
}

/** Cycle du primaire de chaque année (bornes par cycle du PDA de mathématique). */
const CYCLE_OF_GRADE: Record<Grade, "1er" | "2e" | "3e"> = {
  "1re": "1er",
  "2e": "1er",
  "3e": "2e",
  "4e": "2e",
  "5e": "3e",
  "6e": "3e",
};

function ancestors(numero: string, lookup: (numero: string) => string | undefined): string[] {
  const chain: string[] = [];
  let parent = parentNumero(numero);
  while (parent !== null) {
    const text = lookup(parent);
    if (text !== undefined) chain.unshift(text);
    parent = parentNumero(parent);
  }
  return chain;
}
