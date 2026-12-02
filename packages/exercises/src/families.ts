import { formatNumber, type ManipulationInput, type QuadFigure, type VisualSpecInput } from "@mon-prof/visuals";
import type { ExpectedAnswer, KnownError } from "./answers";
import { FRENCH_FAMILIES } from "./francais";
import { GEOMETRY_FAMILIES } from "./geometrie";
import type { Rng } from "./rng";

/**
 * Familles d'exercices de mathématique (phase 4, étape 2). Chacune est rattachée à des
 * objectifs officiels du PDA et respecte les bornes de leur énoncé (ex. « au plus 4 chiffres »,
 * « 0 × 0 à 10 × 10 », « jusqu'aux centièmes »). Le code tire les nombres, calcule la réponse
 * et prépare un visuel d'aide qui montre les mêmes nombres sans donner la réponse.
 */

const OPS = "ma.arithmetique.operations-sur-des-nombres.";
const SENS = "ma.arithmetique.sens-et-ecriture-des-nombres.";

export type Level = 1 | 2 | 3;

/** Thème tiré des intérêts de l'enfant, pour les situations (« Samuel a 245 cartes Pokémon »). */
export interface Theme {
  /** Nom au pluriel, validé (lettres seulement), ex. « cartes Pokémon ». */
  objets: string;
  prenom: string;
  fille: boolean;
}

/** Mot de la liste orthographique (Usito), tel que le donne `frenchDataForGrade`. */
export interface FrenchWord {
  mot: string;
  classe: string;
  genre?: "masculin" | "féminin" | "épicène";
  nombre?: "singulier" | "pluriel" | "invariable";
  ro?: true;
}

/** Données de français validées pour l'année (mots de la liste, formes conjuguées d'Usito). */
export interface FrenchBank {
  mots: readonly FrenchWord[];
  verbes: readonly {
    infinitif: string;
    temps: Partial<Record<string, { pronoms: string[]; formes: string[] }>>;
    participePasse: string[];
  }[];
}

export interface Exercise {
  famille: FamilyId;
  objectif: string;
  niveau: Level;
  /** Consigne courte pour l'enfant (moins de 15 mots). */
  consigne: string;
  /** Ce qui s'affiche au tableau, en notation québécoise (ex. « 4 527 + 1 386 = ? »). */
  enonce: string;
  reponse: ExpectedAnswer;
  /**
   * Pavé numérique, pavé avec barre de fraction, boutons de choix, clavier (français), ou
   * manipulation au tableau (colorier, placer, construire, toucher : seule la réponse du tableau compte).
   */
  saisie: "pave" | "fraction" | "choix" | "texte" | "manipuler";
  /** Ce que l'enfant manipule au tableau pour répondre (sans la réponse). */
  manipulation?: ManipulationInput;
  /** Ce que la voix dit pour une dictée (jamais affiché ni envoyé au modèle). */
  aDire?: string;
  /** Visuel d'aide (mêmes nombres), ou null s'il n'y en a pas de juste. */
  visuel: VisualSpecInput | null;
  /**
   * Visuel qui fait partie de la question, montré avec elle au tableau (ex. la figure à nommer).
   * Jamais la réponse.
   */
  illustration?: VisualSpecInput;
  /** Erreurs fréquentes reconnues par le code (ex. retenue oubliée). */
  erreursConnues: KnownError[];
}

interface GenerateArgs {
  objectif: string;
  niveau: Level;
  rng: Rng;
  theme: Theme | null;
  /** Données de français de l'année (null en mathématique ou si elles manquent). */
  francais: FrenchBank | null;
  /** Conjugaison : temps demandé (sinon, selon le niveau). */
  temps?: ConjugationChoice | null;
  /** Géométrie : la figure demandée par le prof (sinon, selon le niveau). */
  figure?: QuadFigure | null;
  /** Géométrie, sans figure demandée : figures à éviter (déjà réussies pendant la séance). */
  eviter?: readonly QuadFigure[];
}

/** Temps qu'on peut demander pour un exercice de conjugaison (indicatif, annexe 8). */
export const CONJUGATION_CHOICES = [
  "present",
  "passe-compose",
  "imparfait",
  "plus-que-parfait",
  "futur-simple",
  "futur-anterieur",
  "conditionnel-present",
  "conditionnel-passe",
] as const;
export type ConjugationChoice = (typeof CONJUGATION_CHOICES)[number];

export interface Family {
  id: FamilyId;
  /** Titre pour le prof et le parent. */
  titre: string;
  objectifs: readonly string[];
  /** Accepte un thème (situation avec les intérêts de l'enfant). */
  theme: boolean;
  /** A besoin des données de français de l'année. */
  francais?: boolean;
  generate(args: GenerateArgs): Exercise;
}

export const FAMILY_IDS = [
  "faits-addition",
  "faits-multiplication",
  "calcul-pose",
  "terme-manquant-addition",
  "terme-manquant-multiplication",
  "composer-decomposer",
  "comparer-naturels",
  "arrondir",
  "suites",
  "fraction-groupe",
  "fractions-equivalentes",
  "decimaux-comparer",
  "decimaux-addition",
  "colorier-fraction",
  "placer-droite",
  "construire-nombre",
  "classes-de-mots",
  "genre-nom",
  "dictee",
  "pluriel-noms",
  "conjugaison",
  "accords-gn",
  "cotes-paralleles",
  "angles-quadrilatere",
  "nommer-quadrilatere",
] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];

const f = (x: number) => formatNumber(x);
const h = (x: number) => Math.round(x * 100);

function nombre(x: number): ExpectedAnswer {
  return { kind: "nombre", centiemes: h(x) };
}

/** Somme chiffre par chiffre sans retenue (erreur fréquente). */
function sumWithoutCarry(a: number, b: number): number {
  let result = 0;
  let place = 1;
  let x = a;
  let y = b;
  while (x > 0 || y > 0) {
    result += (((x % 10) + (y % 10)) % 10) * place;
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
    place *= 10;
  }
  return result;
}

/** Différence « plus grand chiffre moins plus petit » dans chaque colonne (emprunt oublié). */
function differenceWithoutBorrow(a: number, b: number): number {
  let result = 0;
  let place = 1;
  let x = a;
  let y = b;
  while (x > 0 || y > 0) {
    result += Math.abs((x % 10) - (y % 10)) * place;
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
    place *= 10;
  }
  return result;
}

function hasCarry(a: number, b: number): boolean {
  return sumWithoutCarry(a, b) !== a + b;
}

function hasBorrow(a: number, b: number): boolean {
  return differenceWithoutBorrow(a, b) !== a - b;
}

const errors = (...items: (KnownError | null)[]): KnownError[] => items.filter((e): e is KnownError => e !== null);

function knownIf(condition: boolean, value: number, remarque: string): KnownError | null {
  return condition ? { centiemes: h(value), remarque } : null;
}

/** Il / Elle selon l'enfant. */
const pronoun = (t: Theme) => (t.fille ? "Elle" : "Il");
const pronounLow = (t: Theme) => (t.fille ? "elle" : "il");

/** Droite numérique qui contient des valeurs, avec au plus 20 graduations. */
function lineAround(values: number[]): VisualSpecInput {
  const lo = Math.min(0, ...values);
  const hi = Math.max(...values);
  const span = hi - lo;
  const pas = span <= 20 ? 1 : span <= 40 ? 2 : span <= 100 ? 5 : 10;
  const min = Math.floor(lo / pas) * pas;
  const max = Math.max(min + pas, Math.ceil(hi / pas) * pas);
  return {
    type: "droite_numerique",
    min,
    max,
    pas,
    etiquetteChaque: pas === 1 ? 5 : pas === 2 ? 5 : 2,
    points: values.map((v) => ({ valeur: v, etiquette: f(v) })),
  };
}

// ---------------------------------------------------------------------------

const faitsAddition: Family = {
  id: "faits-addition",
  titre: "Faits d'addition et de soustraction (0 + 0 à 10 + 10)",
  objectifs: [`${OPS}A.2.c`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const a = rng.int(niveau === 1 ? 0 : 1, niveau === 1 ? 9 : 10);
    const b = niveau === 1 ? rng.int(0, 10 - a) : rng.int(1, 10);
    if (niveau === 3 && rng.chance(0.5)) {
      const c = a + b;
      return {
        famille: "faits-addition",
        objectif,
        niveau,
        consigne: "Calcule.",
        enonce: `${c} − ${b} = ?`,
        reponse: nombre(a),
        saisie: "pave",
        visuel: { type: "cadres_dix", groupes: [{ nombre: c, couleur: "a", barres: b }] },
        erreursConnues: errors(knownIf(true, c + b, "a additionné au lieu de soustraire")),
      };
    }
    return {
      famille: "faits-addition",
      objectif,
      niveau,
      consigne: "Calcule.",
      enonce: `${a} + ${b} = ?`,
      reponse: nombre(a + b),
      saisie: "pave",
      visuel: {
        type: "cadres_dix",
        groupes: [
          { nombre: a, couleur: "a" },
          { nombre: b, couleur: "b" },
        ],
      },
      erreursConnues: [],
    };
  },
};

const faitsMultiplication: Family = {
  id: "faits-multiplication",
  titre: "Faits de multiplication et de division (0 × 0 à 10 × 10)",
  objectifs: [`${OPS}A.6.a`, `${OPS}A.6.c`],
  theme: true,
  generate({ objectif, niveau, rng, theme }) {
    const a = niveau === 1 ? rng.pick([1, 2, 5, 10]) : rng.int(2, 10);
    const b = rng.int(niveau === 1 ? 1 : 2, 10);
    if (niveau === 3 && rng.chance(0.5)) {
      const c = a * b;
      return {
        famille: "faits-multiplication",
        objectif,
        niveau,
        consigne: "Calcule.",
        enonce: `${c} ÷ ${b} = ?`,
        reponse: nombre(a),
        saisie: "pave",
        visuel: { type: "disposition_rectangulaire", rangees: a, colonnes: b },
        erreursConnues: errors(knownIf(c - b !== a, c - b, "a soustrait au lieu de diviser")),
      };
    }
    // Situation seulement quand les deux facteurs dépassent 1 (« 1 boîtes » ne se dit pas).
    const situation =
      theme !== null && a > 1 && b > 1
        ? `Il y a ${a} boîtes de ${b} ${theme.objets}. Combien de ${theme.objets} en tout ?`
        : null;
    return {
      famille: "faits-multiplication",
      objectif,
      niveau,
      consigne: situation ?? "Calcule.",
      enonce: situation ?? `${a} × ${b} = ?`,
      reponse: nombre(a * b),
      saisie: "pave",
      visuel: { type: "disposition_rectangulaire", rangees: a, colonnes: b },
      erreursConnues: errors(knownIf(a + b !== a * b, a + b, "a additionné au lieu de multiplier")),
    };
  },
};

function pickOperands(rng: Rng, niveau: Level, op: "+" | "-"): [number, number] {
  for (let tries = 0; tries < 200; tries++) {
    let a: number;
    let b: number;
    if (niveau === 1) {
      a = rng.int(11, 98);
      b = rng.int(10, 89);
    } else if (niveau === 2) {
      a = rng.int(100, 999);
      b = rng.int(100, 899);
    } else {
      a = rng.int(1000, 9999);
      b = rng.int(100, 9999);
    }
    if (op === "-" && b >= a) [a, b] = [b, a];
    if (op === "-" && a === b) continue;
    const regroup = op === "+" ? hasCarry(a, b) : hasBorrow(a, b);
    if (niveau === 1 && regroup) continue;
    if (niveau >= 2 && !regroup) continue;
    return [a, b];
  }
  return op === "+" ? [24, 13] : [57, 23];
}

const calculPose: Family = {
  id: "calcul-pose",
  titre: "Addition et soustraction posées (nombres d'au plus 4 chiffres)",
  objectifs: [`${OPS}A.4.b`, `${OPS}A.4.c`],
  theme: true,
  generate({ objectif, niveau, rng, theme }) {
    const op = objectif.endsWith("A.4.c") ? "-" : "+";
    const [a, b] = pickOperands(rng, niveau, op);
    const result = op === "+" ? a + b : a - b;
    const t = theme;
    const situation =
      t === null
        ? null
        : op === "+"
          ? `${t.prenom} a ${f(a)} ${t.objets}. ${pronoun(t)} en reçoit ${f(b)} autres. Combien en a-t-${pronounLow(t)} maintenant ?`
          : `${t.prenom} a ${f(a)} ${t.objets}. ${pronoun(t)} en donne ${f(b)}. Combien lui en reste-t-il ?`;
    return {
      famille: "calcul-pose",
      objectif,
      niveau,
      consigne: situation === null ? "Calcule." : "Lis bien la situation.",
      enonce: situation ?? `${f(a)} ${op === "+" ? "+" : "−"} ${f(b)} = ?`,
      reponse: nombre(result),
      saisie: "pave",
      visuel: { type: "operation_posee", operation: op, termes: [a, b] },
      erreursConnues:
        op === "+"
          ? errors(knownIf(hasCarry(a, b), sumWithoutCarry(a, b), "retenue oubliée"))
          : errors(
              knownIf(hasBorrow(a, b), differenceWithoutBorrow(a, b), "emprunt oublié : il a fait « grand chiffre moins petit chiffre » dans une colonne"),
              knownIf(true, a + b, "a additionné au lieu de soustraire"),
            ),
    };
  },
};

const termeManquantAddition: Family = {
  id: "terme-manquant-addition",
  titre: "Terme manquant : addition et soustraction (7 + □ = 15)",
  objectifs: [`${OPS}A.5`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const max = niveau === 1 ? 10 : niveau === 2 ? 20 : 100;
    const a = rng.int(niveau === 3 ? 10 : 1, Math.floor(max / 2));
    const b = rng.int(1, max - a);
    const c = a + b;
    const forms = niveau === 1 ? ["a+?=c"] : ["a+?=c", "?+b=c", "c-?=a", "?-b=a"];
    const form = rng.pick(forms);
    const table: Record<string, [string, number, number[]]> = {
      "a+?=c": [`${f(a)} + □ = ${f(c)}`, b, [a, c]],
      "?+b=c": [`□ + ${f(b)} = ${f(c)}`, a, [b, c]],
      "c-?=a": [`${f(c)} − □ = ${f(a)}`, b, [a, c]],
      "?-b=a": [`□ − ${f(b)} = ${f(a)}`, c, [a]],
    };
    const [enonce, answer, shown] = table[form] ?? table["a+?=c"] ?? ["", 0, []];
    return {
      famille: "terme-manquant-addition",
      objectif,
      niveau,
      consigne: "Quel nombre va dans la case ?",
      enonce,
      reponse: nombre(answer),
      saisie: "pave",
      visuel: lineAround(shown),
      erreursConnues: [],
    };
  },
};

const termeManquantMultiplication: Family = {
  id: "terme-manquant-multiplication",
  titre: "Terme manquant : multiplication et division (4 × □ = 28)",
  objectifs: [`${OPS}A.8`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const a = niveau === 1 ? rng.pick([2, 5, 10]) : rng.int(2, 10);
    const b = rng.int(2, 10);
    const c = a * b;
    const forms = niveau === 1 ? ["a*?=c"] : niveau === 2 ? ["a*?=c", "?*b=c"] : ["c/?=a", "?/b=a", "c/b=?"];
    const form = rng.pick(forms);
    const table: Record<string, [string, number]> = {
      "a*?=c": [`${a} × □ = ${c}`, b],
      "?*b=c": [`□ × ${b} = ${c}`, a],
      "c/?=a": [`${c} ÷ □ = ${a}`, b],
      "?/b=a": [`□ ÷ ${b} = ${a}`, c],
      "c/b=?": [`${c} ÷ ${b} = □`, a],
    };
    const [enonce, answer] = table[form] ?? table["a*?=c"] ?? ["", 0];
    return {
      famille: "terme-manquant-multiplication",
      objectif,
      niveau,
      consigne: "Quel nombre va dans la case ?",
      enonce,
      reponse: nombre(answer),
      saisie: "pave",
      visuel: { type: "disposition_rectangulaire", rangees: a, colonnes: b },
      erreursConnues: [],
    };
  },
};

const PLACE_VALUES = [10000, 1000, 100, 10, 1] as const;
const PLACE_LABELS: Record<number, string> = {
  10000: "dizaines de mille",
  1000: "unités de mille",
  100: "centaines",
  10: "dizaines",
  1: "unités",
};

const composerDecomposer: Family = {
  id: "composer-decomposer",
  titre: "Composer et décomposer un nombre naturel (moins de 100 000)",
  objectifs: [`${SENS}A.5`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const digits = niveau === 1 ? 3 : niveau === 2 ? 4 : 5;
    let x = rng.int(10 ** (digits - 1), 10 ** digits - 1);
    const valueQuestion = niveau === 3 || (niveau === 2 && rng.chance(0.5));
    if (valueQuestion) {
      // Valeur d'un chiffre non nul, présent une seule fois dans le nombre (pas celui des unités).
      const digitAt = (p: number) => Math.floor(x / p) % 10;
      const count = (d: number) => [...String(x)].filter((c) => c === String(d)).length;
      const candidates = () =>
        PLACE_VALUES.filter((p) => p < 10 ** digits && p > 1 && digitAt(p) !== 0 && count(digitAt(p)) === 1);
      let places = candidates();
      for (let tries = 0; places.length === 0 && tries < 50; tries++) {
        x = rng.int(10 ** (digits - 1), 10 ** digits - 1);
        places = candidates();
      }
      const place = places.length > 0 ? rng.pick(places) : 10 ** (digits - 1);
      const digit = Math.floor(x / place) % 10;
      return {
        famille: "composer-decomposer",
        objectif,
        niveau,
        consigne: `Que vaut le chiffre ${digit} dans ce nombre ?`,
        enonce: `${f(x)} : le chiffre ${digit} vaut ?`,
        reponse: nombre(digit * place),
        saisie: "pave",
        visuel: { type: "tableau_numeration", nombres: [x] },
        erreursConnues: errors(knownIf(digit * place !== digit, digit, "a donné le chiffre, pas sa valeur")),
      };
    }
    const parts = PLACE_VALUES.filter((p) => p < 10 ** digits)
      .map((p) => (Math.floor(x / p) % 10) * p)
      .filter((v) => v > 0);
    return {
      famille: "composer-decomposer",
      objectif,
      niveau,
      consigne: "Quel nombre est formé ?",
      enonce: `${parts.map(f).join(" + ")} = ?`,
      reponse: nombre(x),
      saisie: "pave",
      visuel: x <= 9999 ? { type: "blocs_base10", nombre: x } : null,
      erreursConnues: [],
    };
  },
};

/** Deux nombres proches (même début) pour que la comparaison demande de regarder chaque position. */
function closeNumbers(rng: Rng, digits: number): [number, number] {
  const a = rng.int(10 ** (digits - 1), 10 ** digits - 1);
  const place = 10 ** rng.int(0, Math.max(0, digits - 2));
  const lo = 10 ** (digits - 1);
  const hi = 10 ** digits - 1;
  let b = a + rng.pick([-1, 1]) * place * rng.int(1, 9);
  if (b < lo || b > hi || b === a) b = a + place <= hi ? a + place : a - place;
  return [a, b];
}

const comparerNaturels: Family = {
  id: "comparer-naturels",
  titre: "Comparer et ordonner des nombres naturels (moins de 100 000)",
  objectifs: [`${SENS}A.7`, `${SENS}A.8`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    if (objectif.endsWith("A.8")) {
      const digits = niveau === 1 ? 3 : niveau === 2 ? 4 : 5;
      const [a, b] = closeNumbers(rng, digits);
      let c = closeNumbers(rng, digits)[1];
      while (c === a || c === b) c = c + 1 < 10 ** digits ? c + 1 : 10 ** (digits - 1);
      const values = [a, b, c];
      const smallest = values.indexOf(Math.min(...values));
      return {
        famille: "comparer-naturels",
        objectif,
        niveau,
        consigne: "Lequel est le plus petit ?",
        enonce: values.map(f).join("     "),
        reponse: { kind: "choix", options: values.map(f), correct: smallest, valeurs: values },
        saisie: "choix",
        visuel: { type: "tableau_numeration", nombres: values },
        erreursConnues: [],
      };
    }
    const digits = niveau === 1 ? 3 : niveau === 2 ? 4 : 5;
    const [a, b] = closeNumbers(rng, digits);
    if (niveau === 1) {
      return {
        famille: "comparer-naturels",
        objectif,
        niveau,
        consigne: "Lequel est le plus grand ?",
        enonce: `${f(a)}     ${f(b)}`,
        reponse: { kind: "choix", options: [f(a), f(b)], correct: a > b ? 0 : 1, valeurs: [a, b] },
        saisie: "choix",
        visuel: { type: "tableau_numeration", nombres: [a, b] },
        erreursConnues: [],
      };
    }
    const symbol = a < b ? "<" : a > b ? ">" : "=";
    return {
      famille: "comparer-naturels",
      objectif,
      niveau,
      consigne: "Choisis le bon signe.",
      enonce: `${f(a)} ○ ${f(b)}`,
      reponse: { kind: "choix", options: ["<", "=", ">"], correct: ["<", "=", ">"].indexOf(symbol) },
      saisie: "choix",
      visuel: { type: "tableau_numeration", nombres: [a, b] },
      erreursConnues: [],
    };
  },
};

const arrondir: Family = {
  id: "arrondir",
  titre: "Arrondir à la dizaine, à la centaine ou au millier près",
  objectifs: [`${SENS}A.13`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const unit = niveau === 1 ? 10 : niveau === 2 ? 100 : 1000;
    let x = niveau === 1 ? rng.int(11, 998) : niveau === 2 ? rng.int(101, 9998) : rng.int(1001, 99_998);
    if (x % unit === 0) x += 1;
    const lower = Math.floor(x / unit) * unit;
    const rounded = x - lower >= unit / 2 ? lower + unit : lower;
    const label = unit === 10 ? "à la dizaine près" : unit === 100 ? "à la centaine près" : "au millier près";
    return {
      famille: "arrondir",
      objectif,
      niveau,
      consigne: `Arrondis ${label}.`,
      enonce: `${f(x)} arrondi ${label} = ?`,
      reponse: nombre(rounded),
      saisie: "pave",
      visuel: {
        type: "droite_numerique",
        min: lower,
        max: lower + unit,
        pas: unit / 10,
        etiquetteChaque: 5,
        points: [{ valeur: x, etiquette: f(x) }],
      },
      erreursConnues: errors(knownIf(rounded !== lower, lower, "a arrondi vers le bas"), knownIf(rounded === lower, lower + unit, "a arrondi vers le haut")),
    };
  },
};

const suites: Family = {
  id: "suites",
  titre: "Suites de nombres : trouver le terme suivant",
  objectifs: [`${OPS}A.14`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    let terms: number[];
    if (niveau === 1) {
      const step = rng.pick([2, 5, 10]);
      const start = rng.int(0, 20);
      terms = Array.from({ length: 5 }, (_, i) => start + i * step);
    } else if (niveau === 2) {
      const step = rng.int(3, 9);
      const down = rng.chance(0.4);
      const start = down ? rng.int(50, 99) : rng.int(1, 40);
      terms = Array.from({ length: 5 }, (_, i) => start + (down ? -1 : 1) * i * step);
    } else if (rng.chance(0.5)) {
      const start = rng.int(1, 6);
      terms = Array.from({ length: 5 }, (_, i) => start * 2 ** i);
    } else {
      const step = rng.int(11, 25);
      const start = rng.int(10, 200);
      terms = Array.from({ length: 5 }, (_, i) => start + i * step);
    }
    const shown = terms.slice(0, 4);
    const next = terms[4] ?? 0;
    return {
      famille: "suites",
      objectif,
      niveau,
      consigne: "Quel nombre vient ensuite ?",
      enonce: `${shown.map(f).join(", ")}, ?`,
      reponse: nombre(next),
      saisie: "pave",
      visuel: { type: "suite", termes: [...shown, null], montrerEcarts: true },
      erreursConnues: [],
    };
  },
};

const COLLECTIONS: { objet: string; objets: string; couleur: string; forme: "rond" | "carre" | "etoile" | "coeur" }[] = [
  { objet: "bille", objets: "billes", couleur: "orange", forme: "rond" },
  { objet: "étoile", objets: "étoiles", couleur: "orange", forme: "etoile" },
  { objet: "cœur", objets: "cœurs", couleur: "orange", forme: "coeur" },
  { objet: "carré", objets: "carrés", couleur: "orange", forme: "carre" },
];

const fractionGroupe: Family = {
  id: "fraction-groupe",
  titre: "Fraction d'un groupe d'objets",
  objectifs: [`${SENS}B.3`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const total = rng.int(2, niveau === 1 ? 6 : niveau === 2 ? 10 : 12);
    const colored = rng.int(1, total - 1);
    const c = rng.pick(COLLECTIONS);
    return {
      famille: "fraction-groupe",
      objectif,
      niveau,
      consigne: `Quelle fraction des ${c.objets} est ${c.couleur} ?`,
      enonce: `${colored} ${colored > 1 ? c.objets : c.objet} ${c.couleur} sur ${total} : quelle fraction ?`,
      reponse: { kind: "fraction", num: colored, den: total, equivalentes: true },
      saisie: "fraction",
      visuel: { type: "fraction_collection", total, colores: colored, objet: c.forme },
      erreursConnues: [],
    };
  },
};

const fractionsEquivalentes: Family = {
  id: "fractions-equivalentes",
  titre: "Fractions équivalentes (1/2 = ?/8)",
  objectifs: [`${OPS}B.1`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const den = niveau === 1 ? 2 : niveau === 2 ? rng.pick([3, 4]) : rng.int(2, 6);
    const num = rng.int(1, den - 1);
    const maxFactor = Math.floor(12 / den);
    const k = rng.int(2, Math.max(2, maxFactor));
    const askDen = niveau === 3 && rng.chance(0.4);
    return {
      famille: "fractions-equivalentes",
      objectif,
      niveau,
      consigne: "Quel nombre va dans la case ?",
      enonce: askDen ? `${num}/${den} = ${num * k}/□` : `${num}/${den} = □/${den * k}`,
      reponse: nombre(askDen ? den * k : num * k),
      saisie: "pave",
      visuel: { type: "fraction_forme", forme: "rectangle", parts: den, colorees: num, montrerFraction: true },
      erreursConnues: errors(knownIf(!askDen, num + (den * k - den), "a ajouté au lieu de multiplier")),
    };
  },
};

function decimalPair(rng: Rng, niveau: Level): [number, number] {
  if (niveau === 1) {
    const w = rng.int(0, 5);
    const a = w + rng.int(1, 9) / 10;
    let b = w + rng.int(1, 9) / 10;
    if (h(a) === h(b)) b = a + 0.1 > w + 0.95 ? a - 0.1 : a + 0.1;
    return [Math.round(a * 10) / 10, Math.round(b * 10) / 10];
  }
  if (niveau === 2) {
    const w = rng.int(0, 9);
    const d1 = rng.int(1, 9);
    const d2 = rng.int(1, 9);
    const a = w + d1 / 10 + d2 / 100;
    const b = d1 === d2 ? a + 0.01 : w + d2 / 10 + d1 / 100;
    return [Math.round(a * 100) / 100, Math.round(b * 100) / 100];
  }
  // Pièges : moins de chiffres ne veut pas dire plus petit (0,5 et 0,45).
  const w = rng.int(0, 9);
  const t = rng.int(2, 9);
  const a = w + t / 10;
  const b = w + (t - 1) / 10 + rng.int(1, 9) / 100;
  return rng.chance(0.5) ? [Math.round(a * 10) / 10, Math.round(b * 100) / 100] : [Math.round(b * 100) / 100, Math.round(a * 10) / 10];
}

const decimauxComparer: Family = {
  id: "decimaux-comparer",
  titre: "Comparer des nombres décimaux (jusqu'aux centièmes)",
  objectifs: [`${SENS}C.8`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const [a, b] = decimalPair(rng, niveau);
    return {
      famille: "decimaux-comparer",
      objectif,
      niveau,
      consigne: "Lequel est le plus grand ?",
      enonce: `${f(a)}     ${f(b)}`,
      reponse: { kind: "choix", options: [f(a), f(b)], correct: a > b ? 0 : 1, valeurs: [a, b] },
      saisie: "choix",
      visuel: { type: "tableau_numeration", nombres: [a, b] },
      erreursConnues: [],
    };
  },
};

const decimauxAddition: Family = {
  id: "decimaux-addition",
  titre: "Additionner et soustraire des nombres décimaux (jusqu'aux centièmes)",
  objectifs: [`${OPS}C.3.a`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const op = niveau === 3 && rng.chance(0.5) ? "-" : rng.chance(0.3) ? "-" : "+";
    let a: number;
    let b: number;
    if (niveau === 1) {
      a = rng.int(1, 9) + rng.int(1, 4) / 10;
      b = rng.int(1, 9) + rng.int(1, 4) / 10;
    } else if (niveau === 2) {
      a = rng.int(1, 9) + rng.int(1, 9) / 10 + rng.int(0, 9) / 100;
      b = rng.int(1, 9) + rng.int(1, 9) / 10;
    } else {
      a = rng.int(2, 19) + rng.int(0, 9) / 10 + rng.int(1, 9) / 100;
      b = rng.int(1, 9) + rng.int(0, 9) / 10 + rng.int(1, 9) / 100;
    }
    a = Math.round(a * 100) / 100;
    b = Math.round(b * 100) / 100;
    if (op === "-" && b > a) [a, b] = [b, a];
    const result = op === "+" ? (h(a) + h(b)) / 100 : (h(a) - h(b)) / 100;
    return {
      famille: "decimaux-addition",
      objectif,
      niveau,
      consigne: "Calcule.",
      enonce: `${f(a)} ${op === "+" ? "+" : "−"} ${f(b)} = ?`,
      reponse: nombre(result),
      saisie: "pave",
      visuel: { type: "operation_posee", operation: op, termes: [a, b] },
      erreursConnues: [],
    };
  },
};

// ------------------------------------------------------------------ manipuler (phase 4, étape 4)

const colorierFraction: Family = {
  id: "colorier-fraction",
  titre: "Colorier une fraction ou un nombre décimal, au tableau (niveau 1 : un tout ; 2 : une collection ; 3 : parts plus petites)",
  objectifs: [`${SENS}B.2`, `${SENS}C.1`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    if (objectif === `${SENS}C.1`) {
      // Nombre décimal sur la grille de cent : dixièmes au niveau 1, centièmes ensuite.
      const cents = niveau === 1 ? rng.int(1, 9) * 10 : niveau === 2 ? rng.pick([...Array(89).keys()].map((i) => i + 11).filter((c) => c % 10 !== 0)) : rng.int(1, 99);
      const value = cents / 100;
      const reversed = (cents % 10) * 10 + Math.floor(cents / 10);
      return {
        famille: "colorier-fraction",
        objectif,
        niveau,
        consigne: "Colorie la grille pour montrer ce nombre.",
        enonce: `Colorie ${f(value)} de la grille.`,
        reponse: nombre(cents),
        saisie: "manipuler",
        manipulation: { kind: "colorier", visuel: { type: "grille_cent", colorees: 0 } },
        visuel: { type: "tableau_numeration", nombres: [value] },
        erreursConnues: errors(
          cents % 10 === 0 ? knownIf(true, cents / 10, `${f(value)}, c'est ${cents / 10} dixièmes : ${cents / 10} rangées de 10 cases`) : null,
          cents % 10 !== 0 ? knownIf(reversed !== cents, reversed, "regarde l'ordre des chiffres : les dixièmes, puis les centièmes") : null,
        ),
      };
    }
    if (niveau === 2) {
      // Fraction d'une collection : « 2/3 des 9 étoiles » (6 étoiles).
      const den = rng.int(2, 4);
      const k = rng.int(2, Math.floor(12 / den));
      const num = rng.int(1, den - 1);
      const c = rng.pick(COLLECTIONS);
      return {
        famille: "colorier-fraction",
        objectif,
        niveau,
        consigne: "Colorie la bonne quantité d'objets.",
        enonce: `Colorie ${num}/${den} des ${den * k} ${c.objets}.`,
        reponse: nombre(num * k),
        saisie: "manipuler",
        manipulation: { kind: "colorier", visuel: { type: "fraction_collection", total: den * k, colores: 0, objet: c.forme } },
        visuel: { type: "disposition_rectangulaire", rangees: den, colonnes: k },
        erreursConnues: errors(knownIf(k > 1, num, `${num}/${den} : fais ${den} groupes égaux, puis colorie ${num} ${num > 1 ? "groupes" : "groupe"}`)),
      };
    }
    // Un tout : rectangle ou cercle. Niveau 3 : les parts sont plus petites que la fraction (1/2 d'un cercle en 8).
    const den = rng.int(2, 4);
    const k = niveau === 1 ? 1 : rng.int(2, Math.floor(12 / den));
    const num = rng.int(1, den - 1);
    const forme = rng.pick(["rectangle", "cercle"] as const);
    const parts = den * k;
    const nom = forme === "rectangle" ? "du rectangle" : "du cercle";
    return {
      famille: "colorier-fraction",
      objectif,
      niveau,
      consigne: "Touche les parts pour colorier la fraction.",
      enonce: `Colorie ${num}/${den} ${nom}.`,
      reponse: nombre(num * k),
      saisie: "manipuler",
      manipulation: { kind: "colorier", visuel: { type: "fraction_forme", forme, parts, colorees: 0 } },
      visuel: k > 1 ? { type: "fraction_forme", forme, parts: den, colorees: num, montrerFraction: true } : null,
      erreursConnues: errors(
        knownIf(parts - num * k !== num * k, parts - num * k, "tu as colorié la partie qui reste"),
        knownIf(k > 1, num, `les parts sont plus petites : ${num}/${den}, c'est plus de ${num} ${num > 1 ? "parts" : "part"}`),
      ),
    };
  },
};

const placerDroite: Family = {
  id: "placer-droite",
  titre: "Situer un nombre sur la droite numérique, au tableau (niveau 1 : 0 à 20 ; 2 : graduée de 1 en 1 ; 3 : de 10 en 10)",
  objectifs: [`${SENS}A.10`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const pas = niveau === 3 ? 10 : 1;
    const min = niveau === 1 ? 0 : niveau === 2 ? rng.int(1, 98) * 10 : rng.int(1, 98) * 100;
    const max = min + 20 * pas;
    // Un nombre entre deux étiquettes : il faut compter les graduations.
    const offsets = [...Array(19).keys()].map((i) => i + 1).filter((i) => i % 5 !== 0);
    const target = min + rng.pick(offsets) * pas;
    return {
      famille: "placer-droite",
      objectif,
      niveau,
      consigne: "Touche la droite là où va ce nombre.",
      enonce: `Place ${f(target)} sur la droite.`,
      reponse: nombre(target),
      saisie: "manipuler",
      manipulation: { kind: "placer", visuel: { type: "droite_numerique", min, max, pas, etiquetteChaque: 5 } },
      visuel: null,
      erreursConnues: errors(
        knownIf(true, target - pas, "tout près : compte les graduations une à une"),
        knownIf(true, target + pas, "tout près : compte les graduations une à une"),
      ),
    };
  },
};

const construireNombre: Family = {
  id: "construire-nombre",
  titre: "Construire un nombre avec les blocs base 10, au tableau (niveau 1 : 2 chiffres ; 2 : 3 ; 3 : 4)",
  objectifs: [`${SENS}A.4.b`],
  theme: false,
  generate({ objectif, niveau, rng }) {
    const digits = niveau + 1;
    const target = rng.int(10 ** (digits - 1), 10 ** digits - 1);
    const reversed = Number(String(target).split("").reverse().join(""));
    return {
      famille: "construire-nombre",
      objectif,
      niveau,
      consigne: "Construis ce nombre avec les blocs.",
      enonce: `Construis ${f(target)} avec les blocs.`,
      reponse: nombre(target),
      saisie: "manipuler",
      manipulation: { kind: "construire", chiffres: digits },
      visuel: { type: "tableau_numeration", nombres: [target] },
      erreursConnues: errors(knownIf(reversed !== target, reversed, "les chiffres sont à l'envers : regarde la valeur de chaque position")),
    };
  },
};

export const FAMILIES: readonly Family[] = [
  faitsAddition,
  faitsMultiplication,
  calculPose,
  termeManquantAddition,
  termeManquantMultiplication,
  composerDecomposer,
  comparerNaturels,
  arrondir,
  suites,
  fractionGroupe,
  fractionsEquivalentes,
  decimauxComparer,
  decimauxAddition,
  colorierFraction,
  placerDroite,
  construireNombre,
  ...FRENCH_FAMILIES,
  ...GEOMETRY_FAMILIES,
];

/** Famille qui sait faire des exercices pour cet objectif officiel. */
export function familyForObjective(objectif: string): Family | null {
  return FAMILIES.find((fam) => fam.objectifs.includes(objectif)) ?? null;
}
