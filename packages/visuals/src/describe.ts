import { formatNumber } from "./format";
import type { VisualSpec } from "./schema";

const n = (x: number) => formatNumber(x, { separator: " " });

function plural(count: number, one: string, many: string): string {
  return `${n(count)} ${count > 1 ? many : one}`;
}

/** Description courte en français (lecteurs d'écran, journal de séance, rappel pour le prof). */
export function describeVisual(v: VisualSpec): string {
  switch (v.type) {
    case "cadres_dix":
      return `Cadres de dix : ${v.groupes
        .map((g) => {
          const color = g.couleur === "a" ? "bleus" : "orange";
          const base = plural(g.nombre, `jeton ${g.couleur === "a" ? "bleu" : "orange"}`, `jetons ${color}`);
          return g.barres > 0 ? `${base}, dont ${n(g.barres)} barrés` : base;
        })
        .join(" et ")}.`;
    case "droite_numerique": {
      const parts = [`Droite numérique de ${n(v.min)} à ${n(v.max)}, graduée de ${n(v.pas)} en ${n(v.pas)}`];
      if (v.points.length > 0) {
        parts.push(`points : ${v.points.map((p) => (p.etiquette ? `${p.etiquette} (${n(p.valeur)})` : n(p.valeur))).join(", ")}`);
      }
      if (v.bonds.length > 0) {
        parts.push(`bonds : ${v.bonds.map((b) => `de ${n(b.de)} à ${n(b.a)}${b.etiquette ? ` (${b.etiquette})` : ""}`).join(", ")}`);
      }
      return `${parts.join(" ; ")}.`;
    }
    case "blocs_base10": {
      const x = v.nombre;
      const pieces = [
        [Math.floor(x / 1000), "gros cube", "gros cubes"],
        [Math.floor(x / 100) % 10, "plaque", "plaques"],
        [Math.floor(x / 10) % 10, "bâtonnet", "bâtonnets"],
        [x % 10, "petit cube", "petits cubes"],
      ] as const;
      const listed = pieces.filter(([c]) => c > 0).map(([c, one, many]) => plural(c, one, many));
      return `Blocs base 10 : ${listed.length > 0 ? listed.join(", ") : "aucun bloc"}.`;
    }
    case "tableau_numeration":
      return `Tableau de numération : ${v.nombres.map(n).join(" ; ")}.`;
    case "operation_posee":
      return `${v.operation === "+" ? "Addition" : "Soustraction"} posée : ${n(v.termes[0])} ${v.operation === "+" ? "plus" : "moins"} ${n(v.termes[1])}${
        v.montrerResultat ? "" : ", résultat à trouver"
      }.`;
    case "disposition_rectangulaire":
      return `${plural(v.rangees, "rangée", "rangées")} de ${plural(v.colonnes, "point", "points")}.`;
    case "fraction_forme":
      return `${v.forme === "cercle" ? "Cercle" : "Rectangle"} partagé en ${plural(v.parts, "part égale", "parts égales")}, ${plural(
        v.colorees,
        "colorée",
        "colorées",
      )}.`;
    case "fraction_collection":
      return `Groupe de ${plural(v.total, "objet", "objets")}, dont ${plural(v.colores, "coloré", "colorés")}.`;
    case "grille_cent":
      return `Grille de cent cases, ${plural(v.colorees, "case colorée", "cases colorées")}.`;
    case "suite":
      return `Suite : ${v.termes.map((t) => (t === null ? "?" : n(t))).join(", ")}.`;
  }
}
