import { formatNumber } from "./format";
import { figureFacts, QUAD_NAMES } from "./geometry";
import type { Manipulation, QUAD_MARKS, VisualSpec } from "./schema";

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
    case "boites_classes":
      return `Le mot « ${v.mot} » et les boîtes ${v.boites.join(", ")}${v.rangeDans !== null ? ` ; il est rangé dans la boîte ${v.boites[v.rangeDans] ?? ""}` : ""}.`;
    case "etiquette_mot":
      return `Étiquette : ${[v.avant, v.mot, v.apres].filter((x) => x !== undefined && x !== "").join(" ")}${
        v.surligne ? ` (lettres « ${v.mot.slice(v.surligne.debut, v.surligne.fin)} » surlignées)` : ""
      }.`;
    case "mot_a_trous":
      return `Mot en ${plural(v.cases.length, "case", "cases")} : ${v.cases.map((c) => c ?? "_").join(" ")}.`;
    case "tableau_conjugaison":
      return `Conjugaison du verbe ${v.verbe}, ${v.temps} : ${v.lignes.map((l) => `${l.pronom} ${l.forme ?? "?"}`).join(", ")}.`;
    case "chaine_accords": {
      const donneur = v.mots.find((m) => m.role === "donneur")?.texte ?? "";
      const receveurs = v.mots.filter((m) => m.role === "receveur").map((m) => m.texte);
      return `Chaîne d'accords : le nom « ${donneur} » donne son genre et son nombre${v.trait ? ` (${v.trait})` : ""} à ${receveurs.map((r) => `« ${r} »`).join(" et ")}.`;
    }
    case "quadrilatere": {
      // Le nom n'est dit que s'il est écrit au tableau : une figure à nommer ne donne pas la réponse.
      const marks = v.marques.map((m) => QUAD_MARK_TEXT[m]);
      return `${v.montrerNom ? capitalize(QUAD_NAMES[v.figure]) : "Quadrilatère, une figure à 4 côtés"}${
        marks.length > 0 ? ` ; ${marks.join(", ")}` : ""
      }.`;
    }
    case "dessin": {
      const forms = v.formes.map((f) => {
        const label = "etiquette" in f && f.etiquette !== undefined ? ` « ${f.etiquette} »` : "";
        switch (f.forme) {
          case "polygone":
            return `${f.points.length === 3 ? "triangle" : f.points.length === 4 ? "quadrilatère" : `polygone à ${f.points.length} côtés`} ${f.couleur}${label}`;
          case "segment":
            return `${f.fleche ? "flèche" : "segment"} ${f.couleur}${label}`;
          case "cercle":
            return `cercle ${f.couleur}${label}`;
          case "point":
            return `point${label}`;
          case "texte":
            return `texte « ${f.texte} »`;
        }
      });
      return `Dessin${v.titre !== undefined ? ` « ${v.titre} »` : ""} : ${forms.join(", ")}.`;
    }
  }
}

const QUAD_MARK_TEXT: Record<(typeof QUAD_MARKS)[number], string> = {
  prolonger: "côtés prolongés en pointillé",
  paralleles: "côtés parallèles marqués en couleur",
  angles_droits: "angles droits marqués",
  cotes_egaux: "côtés de même longueur marqués",
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Ce que l'enfant manipule au tableau, dit simplement (pour le prof et les lecteurs d'écran). */
export function describeManipulation(m: Manipulation): string {
  switch (m.kind) {
    case "colorier":
      if (m.visuel.type === "grille_cent") return "colorier des cases de la grille de cent (toucher une case colore jusqu'à elle)";
      if (m.visuel.type === "fraction_collection") return `colorier des objets d'une collection de ${n(m.visuel.total)}`;
      return `colorier des parts d'un ${m.visuel.forme} partagé en ${plural(m.visuel.parts, "part", "parts")}`;
    case "placer":
      return `placer un point sur une droite graduée de ${n(m.visuel.min)} à ${n(m.visuel.max)}, de ${n(m.visuel.pas)} en ${n(m.visuel.pas)}`;
    case "construire":
      return "construire un nombre avec des blocs base 10 (ajouter, enlever, échanger 10 contre 1)";
    case "ranger":
      return `ranger le mot « ${m.mot} » dans une boîte : ${m.boites.join(", ")}`;
    case "toucher":
      return `toucher, dans « ${m.mots.join(" ")} », les mots qui reçoivent le genre et le nombre du nom « ${m.mots[m.donneur] ?? ""} »`;
    case "toucher_figure":
      return `toucher ${m.cible === "cotes" ? "des côtés" : "des angles"} d'une figure à 4 côtés (${(m.cible === "cotes" ? figureFacts(m.visuel.figure, m.visuel.variante).sides : figureFacts(m.visuel.figure, m.visuel.variante).angles).join(", ")})`;
  }
}
