import { conjugationStem, figureFacts, formatNumber, type Manipulation, type VisualSpec } from "@mon-prof/visuals";
import type { Exercise } from "./families";

/**
 * Indice 3 de l'échelle (phase 4, étape 5 ; docs/tdah-pedagogie.md) : la première étape de
 * l'exercice, faite ensemble. Calculée par le code à partir des nombres et des mots de
 * l'exercice, jamais par le modèle ; elle aide à démarrer sans donner la réponse finale.
 */

const f = (x: number) => formatNumber(x);
const plural = (n: number, one: string, many: string) => `${f(n)} ${n > 1 ? many : one}`;

const BLOCK_NAMES = [
  ["gros cube", "gros cubes"],
  ["plaque", "plaques"],
  ["bâtonnet", "bâtonnets"],
  ["petit cube", "petits cubes"],
] as const;

function numbersOf(text: string): number[] {
  return [...text.replace(/[   ](?=\d{3}\b)/g, "").matchAll(/\d+(?:,\d+)?/g)].map((m) => Number((m[0] ?? "0").replace(",", ".")));
}

export function firstStep(ex: Exercise, visuel: VisualSpec | null, manipulation: Manipulation | null): string | null {
  switch (ex.famille) {
    case "faits-addition": {
      if (visuel?.type !== "cadres_dix") return null;
      const [g] = visuel.groupes;
      if (g !== undefined && g.barres > 0) return `Il y a ${f(g.nombre)} jetons : barre-en ${f(g.barres)}, un à la fois, puis compte ceux qui restent.`;
      const [a = 0, b = 0] = visuel.groupes.map((x) => x.nombre);
      return `Commence par le plus grand nombre, ${f(Math.max(a, b))}, et avance de ${f(Math.min(a, b))}.`;
    }
    case "faits-multiplication": {
      if (visuel?.type !== "disposition_rectangulaire") return null;
      if (ex.enonce.includes("÷")) return `Fais des rangées de ${f(visuel.colonnes)} points : combien de rangées faut-il ?`;
      return `${plural(visuel.rangees, "rangée", "rangées")} de ${f(visuel.colonnes)} : compte par bonds de ${f(visuel.colonnes)}.`;
    }
    case "calcul-pose": {
      if (visuel?.type !== "operation_posee") return null;
      const [a, b] = visuel.termes;
      const ua = Math.round(a) % 10;
      const ub = Math.round(b) % 10;
      if (visuel.operation === "+") {
        const s = ua + ub;
        return s >= 10
          ? `Les unités d'abord : ${ua} + ${ub} = ${s}. On écrit ${s - 10} et on retient 1 dizaine.`
          : `Les unités d'abord : ${ua} + ${ub} = ${s}. On écrit ${s}.`;
      }
      return ua >= ub
        ? `Les unités d'abord : ${ua} − ${ub} = ${ua - ub}.`
        : `Les unités d'abord : ${ua} est plus petit que ${ub}. On emprunte une dizaine : ${ua + 10} − ${ub} = ${ua + 10 - ub}.`;
    }
    case "terme-manquant-addition":
      return "Regarde la droite : pars du nombre connu et compte les bonds jusqu'à l'autre.";
    case "terme-manquant-multiplication":
      return "Utilise une table que tu connais : compte par bonds du nombre connu.";
    case "composer-decomposer":
      return ex.enonce.includes("vaut")
        ? "Place le nombre dans le tableau de numération : dans quelle colonne est ce chiffre ?"
        : "Range chaque morceau dans sa colonne du tableau : unités de mille, centaines, dizaines, unités.";
    case "comparer-naturels":
      return "Compare d'abord le nombre de chiffres, puis les chiffres de gauche à droite, un à la fois.";
    case "arrondir": {
      if (visuel?.type !== "droite_numerique") return null;
      const unit = visuel.max - visuel.min;
      const next = unit === 10 ? "des unités" : unit === 100 ? "des dizaines" : "des centaines";
      return `Regarde le chiffre ${next} : est-il plus petit que 5, ou 5 et plus ? Sur la droite, le milieu est la grande graduation du centre.`;
    }
    case "suites": {
      if (visuel?.type !== "suite") return null;
      const [t0, t1] = visuel.termes;
      if (t0 === null || t0 === undefined || t1 === null || t1 === undefined) return null;
      return `De ${f(t0)} à ${f(t1)}, quel est l'écart ? Vérifie qu'il est pareil entre les autres nombres.`;
    }
    case "fraction-groupe": {
      if (visuel?.type !== "fraction_collection") return null;
      return `Compte tous les objets : il y en a ${f(visuel.total)}. C'est le nombre du bas de la fraction.`;
    }
    case "fractions-equivalentes": {
      const m = /(\d+)\/(\d+) = (?:□|\d+)\/(□|\d+)/.exec(ex.enonce);
      if (m === null) return null;
      return m[3] === "□" ? `Regarde les nombres du haut : par combien multiplie-t-on ${m[1]} ?` : `Par combien multiplie-t-on ${m[2]} pour avoir ${m[3]} ?`;
    }
    case "decimaux-comparer":
      return "Compare d'abord les nombres avant la virgule, puis les dixièmes, puis les centièmes.";
    case "decimaux-addition":
      return "Place les nombres en colonnes, virgule sous virgule, puis commence par la colonne de droite.";
    case "colorier-fraction": {
      if (manipulation?.kind !== "colorier") return null;
      const v = manipulation.visuel;
      if (v.type === "grille_cent") {
        const value = numbersOf(ex.enonce)[0] ?? 0;
        const cents = Math.round(value * 100);
        const tenths = Math.floor(cents / 10);
        if (cents % 10 === 0) return `Un dixième, c'est une rangée de dix cases : combien de rangées pour ${f(value)} ?`;
        return tenths > 0
          ? `Commence par les dixièmes : colorie d'abord ${plural(tenths, "rangée pleine", "rangées pleines")} de dix cases.`
          : "Ici, il n'y a pas de dixième : colorie seulement des cases, une à la fois.";
      }
      const m = /(\d+)\/(\d+)/.exec(ex.enonce);
      const den = Number(m?.[2] ?? 1);
      if (v.type === "fraction_collection") return `Fais d'abord ${f(den)} groupes égaux avec les ${f(v.total)} objets.`;
      const k = v.parts / den;
      return k > 1
        ? `Le ${v.forme} a ${f(v.parts)} petites parts : fais d'abord ${f(den)} grandes parts égales de ${f(k)} petites.`
        : `Le ${v.forme} est coupé en ${f(den)} parts égales : c'est le nombre du bas.`;
    }
    case "placer-droite": {
      if (manipulation?.kind !== "placer" || ex.reponse.kind !== "nombre") return null;
      const { min, pas, etiquetteChaque } = manipulation.visuel;
      const target = ex.reponse.centiemes / 100;
      const label = min + Math.floor((target - min) / (pas * etiquetteChaque)) * pas * etiquetteChaque;
      return `Trouve d'abord l'étiquette ${f(label)}, puis avance d'une graduation à la fois en comptant de ${f(pas)} en ${f(pas)}.`;
    }
    case "construire-nombre": {
      if (manipulation?.kind !== "construire" || ex.reponse.kind !== "nombre") return null;
      const target = ex.reponse.centiemes / 100;
      const digits = String(target).padStart(4, "0").split("").map(Number);
      const first = digits.findIndex((d) => d > 0);
      const d = digits[first] ?? 0;
      const [one, many] = BLOCK_NAMES[first] ?? BLOCK_NAMES[3];
      return `Commence par la plus grande position : ${d} ${d > 1 ? many : one}.`;
    }
    case "classes-de-mots":
      return "Peux-tu dire « un » ou « une » devant ce mot ? Et « il » devant ?";
    case "genre-nom": {
      const mot = ex.enonce.replace(/^_+\s*/, "");
      return `Dis « ${mot} » tout haut avec chacun des deux petits mots du tableau : lequel sonne bien ?`;
    }
    case "dictee": {
      if (ex.reponse.kind !== "mot") return null;
      const word = ex.reponse.attendus[0] ?? "";
      const letters = [...word];
      return letters.length >= 4 ? `Le mot commence par « ${letters.slice(0, 2).join("")} ». Réécoute la suite, son par son.` : "Réécoute le mot et dis chaque son tout bas en l'écrivant.";
    }
    case "pluriel-noms": {
      if (visuel?.type !== "etiquette_mot") return null;
      if (visuel.surligne === undefined) return "La règle générale : au pluriel, on ajoute une lettre à la fin du mot.";
      const ending = visuel.mot.slice(visuel.surligne.debut, visuel.surligne.fin);
      if (ending === "al") return "Le mot finit par -al : au pluriel, cette finale change.";
      if (/^[sxz]$/.test(ending)) return `Le mot finit déjà par ${ending} : faut-il ajouter quelque chose ?`;
      return `Le mot finit par -${ending} : quelle lettre ajoute-t-on après -${ending} ?`;
    }
    case "conjugaison": {
      if (visuel?.type !== "tableau_conjugaison") return null;
      const target = visuel.lignes.find((l) => l.forme === null);
      const stem = conjugationStem(visuel.lignes.map((l) => l.forme));
      if (target === undefined) return null;
      const answer = ex.reponse.kind === "mot" ? (ex.reponse.attendus[0] ?? "") : "";
      // Le radical ne doit jamais être la réponse elle-même (« je mange » : radical « mange »).
      return stem !== null && stem.length < answer.length
        ? `Le radical est « ${stem} » : quelle terminaison va avec « ${target.pronom} » ?`
        : `Regarde le tableau : les autres personnes t'aident à trouver la forme avec « ${target.pronom} ».`;
    }
    case "accords-gn": {
      if (manipulation?.kind === "toucher") {
        return `Trouve d'abord le donneur : le nom « ${manipulation.mots[manipulation.donneur] ?? ""} ». Qui reçoit son genre et son nombre ?`;
      }
      if (visuel?.type !== "chaine_accords") return null;
      const donneur = visuel.mots.find((m) => m.role === "donneur")?.texte ?? "";
      const adjectif = ex.enonce.includes("(");
      return `Le nom « ${donneur} » est ${visuel.trait ?? "le donneur"} : ${adjectif ? "l'adjectif" : "le déterminant"} reçoit la même chose.`;
    }
    case "cotes-paralleles": {
      if (manipulation?.kind !== "toucher_figure" || ex.reponse.kind !== "ensemble") return null;
      if (ex.enonce.includes("perpendiculaires")) {
        return "Cherche un coin carré, comme le coin d'une feuille. Ses 2 côtés sont perpendiculaires.";
      }
      const start = ex.reponse.elements[ex.reponse.attendus[0] ?? 0] ?? "côté du haut";
      return `Pars du ${start}. Quel côté va dans la même direction, sans le croiser ?`;
    }
    case "angles-quadrilatere":
      return "Compare chaque angle avec le coin d'une feuille. Pareil : angle droit. Plus fermé : angle aigu. Plus ouvert : angle obtus.";
    case "nommer-quadrilatere": {
      const shown = ex.illustration;
      if (shown === undefined || shown.type !== "quadrilatere") return null;
      const facts = figureFacts(shown.figure, shown.variante ?? 0);
      const pairs = facts.parallelPairs.length;
      return `Compte ses paires de côtés parallèles : ${pairs === 0 ? "il n'y en a aucune" : `il y en a ${pairs}`}. Puis regarde ses angles et ses côtés.`;
    }
    default:
      return null;
  }
}
