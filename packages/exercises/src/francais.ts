import type { VisualSpecInput } from "@mon-prof/visuals";
import { type ExpectedAnswer, type KnownError, normalizeWord } from "./answers";
import type { Family, FrenchBank, FrenchWord, Level } from "./families";

/**
 * Familles d'exercices de français (phase 4, étape 3). Les mots viennent de la liste
 * orthographique officielle (Usito) et les formes conjuguées, des pages Usito des verbes de
 * l'annexe 8 : le code choisit le mot, calcule la bonne réponse et la vérifie. Le pluriel
 * suit les règles du programme (5.1.1 à 5.1.2.3) ; les mots dont le pluriel demande une liste
 * d'exceptions que le programme ne donne pas (-ou, -ail, mots composés…) sont écartés.
 */

const CM = "fr.grammaire-phrase.classes-de-mots.";
const AC = "fr.grammaire-phrase.accords.";
const SO = "fr.code-graphique.systeme-orthographique.";

/** Données manquantes pour l'année (liste non validée, aucun verbe…) : pas d'exercice. */
export class MissingFrenchData extends Error {}

function need<T>(items: readonly T[], what: string): readonly T[] {
  if (items.length === 0) throw new MissingFrenchData(`aucun ${what} pour cette année`);
  return items;
}

// ---------------------------------------------------------------------------
// Outils sur les mots de la liste
// ---------------------------------------------------------------------------

/** Un seul mot (lettres, apostrophe ou trait d'union), sans espace. */
const isSingleWord = (w: string) => /^[\p{L}'’-]+$/u.test(w);
/** Que des lettres : ni apostrophe ni trait d'union. */
const isPlainWord = (w: string) => /^\p{L}+$/u.test(w);
const startsWithVowelSound = (w: string) => /^[aâàeéèêëiîïoôuûüyhœæ]/i.test(w);

function withoutAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").normalize("NFC");
}

/** Classes de mots de chaque mot de la liste (un mot peut en avoir plusieurs). */
function classesByWord(bank: FrenchBank): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const m of bank.mots) {
    const set = map.get(m.mot) ?? new Set<string>();
    set.add(m.classe);
    map.set(m.mot, set);
  }
  return map;
}

interface Noun {
  mot: string;
  genre: "masculin" | "féminin";
}

const nounCache = new WeakMap<FrenchBank, Noun[]>();

/** Noms au singulier dont le genre est sûr (un seul genre, masculin ou féminin, dans la liste). */
function genderedNouns(bank: FrenchBank): Noun[] {
  const cached = nounCache.get(bank);
  if (cached !== undefined) return cached;
  const nouns = findGenderedNouns(bank);
  nounCache.set(bank, nouns);
  return nouns;
}

function findGenderedNouns(bank: FrenchBank): Noun[] {
  const genres = new Map<string, Set<string>>();
  const singular = new Set<string>();
  for (const m of bank.mots) {
    if (m.classe !== "nom") continue;
    const set = genres.get(m.mot) ?? new Set<string>();
    set.add(m.genre ?? "?");
    genres.set(m.mot, set);
    if (m.nombre === "singulier") singular.add(m.mot);
  }
  const nouns: Noun[] = [];
  for (const [mot, set] of genres) {
    const [genre] = [...set];
    if (set.size !== 1 || !singular.has(mot) || !isSingleWord(mot)) continue;
    if (genre === "masculin" || genre === "féminin") nouns.push({ mot, genre });
  }
  return nouns;
}

const article = (n: Noun) => (n.genre === "masculin" ? "un" : "une");

/**
 * Clé de son approximative, seulement pour ÉCARTER de la dictée les mots qui se disent comme
 * un autre mot de la liste (« fin » et « faim », « cour » et « cours »). Mieux vaut en écarter trop.
 */
export function soundKey(word: string): string {
  let w = withoutAccents(word.toLocaleLowerCase("fr-CA")).replace(/['’-]/g, "");
  w = w
    .replace(/ch/g, "§")
    .replace(/ph/g, "f")
    .replace(/qu/g, "k")
    .replace(/gu(?=[ei])/g, "g")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/h/g, "")
    .replace(/eau|au/g, "o")
    .replace(/(?:aim|ain|ein|im|in|um|un)(?![aeiouy])/g, "1")
    .replace(/(?:am|an|em|en)(?![aeiouy])/g, "2")
    .replace(/(?:om|on)(?![aeiouy])/g, "3")
    .replace(/ai|ei/g, "e")
    .replace(/(?:er|ez|et)$/g, "e");
  let previous = "";
  while (previous !== w) {
    previous = w;
    w = w.replace(/[stdxzpg]+$/, "");
    if (w.length > 1) w = w.replace(/e$/, "");
  }
  return w.replace(/y/g, "i").replace(/(.)\1+/g, "$1");
}

/**
 * Autres graphies admises d'un mot : la liste donne parfois la graphie traditionnelle et la
 * graphie rectifiée (« boîte » et « boite »), côte à côte, avec la même classe et le même genre.
 */
function spellingsOf(bank: FrenchBank, entry: FrenchWord): string[] {
  const out = new Set<string>([entry.mot]);
  const i = bank.mots.findIndex((m) => m.mot === entry.mot && m.classe === entry.classe);
  for (const j of [i - 1, i + 1]) {
    const other = bank.mots[j];
    if (other === undefined || other.mot === entry.mot) continue;
    if (other.classe !== entry.classe || other.genre !== entry.genre) continue;
    if (Boolean(other.ro) !== Boolean(entry.ro)) out.add(other.mot);
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// Pluriel des noms (programme, Système orthographique 5.1.1 à 5.1.2.3)
// ---------------------------------------------------------------------------

export type PluralRule = "general" | "sxz" | "x" | "al";

/** Mots qui ne suivent pas les règles du programme (exceptions connues) : jamais demandés. */
const PLURAL_EXCLUDED = new Set([
  "bleu",
  "pneu",
  "émeu",
  "landau",
  "sarrau",
  "bal",
  "carnaval",
  "chacal",
  "festival",
  "récital",
  "régal",
  "cal",
  "œil",
  "ciel",
  "aïeul",
  "monsieur",
  "madame",
  "mademoiselle",
  "bonhomme",
]);

export interface Plural {
  forme: string;
  regle: PluralRule;
  /** Lettres de la finale qui décide (début, fin), ou null pour la règle générale. */
  finale: [number, number] | null;
}

/** Pluriel d'un nom selon les règles du programme, ou null si le mot est écarté. */
export function pluralOf(mot: string): Plural | null {
  if (!isPlainWord(mot) || PLURAL_EXCLUDED.has(mot)) return null;
  if (/(?:ou|ail)$/.test(mot)) return null;
  const n = mot.length;
  if (/[sxz]$/.test(mot)) return { forme: mot, regle: "sxz", finale: [n - 1, n] };
  if (/eau$/.test(mot)) return { forme: `${mot}x`, regle: "x", finale: [n - 3, n] };
  if (/(?:au|eu)$/.test(mot)) return { forme: `${mot}x`, regle: "x", finale: [n - 2, n] };
  if (/al$/.test(mot)) return { forme: `${mot.slice(0, -2)}aux`, regle: "al", finale: [n - 2, n] };
  return { forme: `${mot}s`, regle: "general", finale: null };
}

const RULE_BY_OBJECTIVE: Record<string, PluralRule> = {
  [`${SO}5.1.1`]: "general",
  [`${SO}5.1.2.1`]: "sxz",
  [`${SO}5.1.2.2`]: "x",
  [`${SO}5.1.2.3`]: "al",
};

function pluralErrors(mot: string, p: Plural): KnownError[] {
  const errors: KnownError[] = [];
  if (p.regle !== "sxz") errors.push({ texte: mot, remarque: "il manque la marque du pluriel" });
  if (p.regle === "sxz") errors.push({ texte: `${mot}s`, remarque: "le mot finit déjà par s, x ou z : on n'ajoute rien" });
  if (p.regle === "x") {
    const finale = mot.slice(p.finale?.[0] ?? mot.length);
    errors.push({ texte: `${mot}s`, remarque: `après -${finale}, on ajoute un x` });
  }
  if (p.regle === "al") {
    errors.push({ texte: `${mot}s`, remarque: "pour -al, la finale devient -aux" });
    errors.push({ texte: `${mot}x`, remarque: "la finale -al devient -aux" });
  }
  if (p.regle === "general") errors.push({ texte: `${mot}x`, remarque: "ici, on ajoute un s" });
  return errors;
}

// ---------------------------------------------------------------------------
// Familles
// ---------------------------------------------------------------------------

function mot(attendus: string[]): ExpectedAnswer {
  return { kind: "mot", attendus: [...new Set(attendus)] };
}

function bankOf(francais: FrenchBank | null): FrenchBank {
  if (francais === null) throw new MissingFrenchData("données de français absentes");
  return francais;
}

const CLASS_LABEL: Record<string, string> = { nom: "Nom", adjectif: "Adjectif", verbe: "Verbe", adverbe: "Adverbe" };
const CLASS_BY_OBJECTIVE: Record<string, string> = {
  [`${CM}1.2.1`]: "nom",
  [`${CM}1.4.1.1`]: "adjectif",
  [`${CM}1.5.1`]: "verbe",
  [`${CM}1.7.1`]: "adverbe",
};

const classesDeMots: Family = {
  id: "classes-de-mots",
  titre: "Classes de mots : nom, adjectif, verbe, adverbe",
  objectifs: [`${CM}1.2.1`, `${CM}1.4.1.1`, `${CM}1.5.1`, `${CM}1.7.1`],
  theme: false,
  francais: true,
  generate({ objectif, niveau, rng, francais }) {
    const bank = bankOf(francais);
    const target = CLASS_BY_OBJECTIVE[objectif] ?? "nom";
    const boxes =
      niveau === 1 ? (target === "adverbe" ? ["nom", "verbe", "adverbe"] : ["nom", "adjectif", "verbe"]) : ["nom", "adjectif", "verbe", "adverbe"];
    const classes = classesByWord(bank);
    const pool = (classe: string) =>
      [...classes].filter(([w, set]) => set.size === 1 && set.has(classe) && isSingleWord(w)).map(([w]) => w);
    const drawn = rng.chance(0.6) ? target : rng.pick(boxes);
    const classe = pool(drawn).length > 0 ? drawn : target;
    const word = rng.pick(need(pool(classe), "mot"));
    const correct = boxes.indexOf(classe);
    return {
      famille: "classes-de-mots",
      objectif,
      niveau,
      consigne: "Dans quelle boîte va ce mot ?",
      enonce: word,
      reponse: { kind: "choix", options: boxes.map((b) => CLASS_LABEL[b] ?? b), correct: correct === -1 ? 0 : correct },
      saisie: "choix",
      // Au tableau : l'enfant range le mot dans sa boîte (la voix et les mots restent possibles).
      manipulation: { kind: "ranger", mot: word, boites: boxes as ("nom" | "adjectif" | "verbe" | "adverbe")[] },
      visuel: { type: "boites_classes", mot: word, boites: boxes as ("nom" | "adjectif" | "verbe" | "adverbe")[], rangeDans: null },
      erreursConnues: [],
    };
  },
};

const genreNom: Family = {
  id: "genre-nom",
  titre: "Genre du nom : un ou une ?",
  objectifs: [`${CM}1.2.4`],
  theme: false,
  francais: true,
  generate({ objectif, niveau, rng, francais }) {
    const nouns = genderedNouns(bankOf(francais));
    // Niveau 1 : début par une consonne ; niveau 3 : début par une voyelle ou un h (« l'… » cache le genre).
    const byLevel = nouns.filter((n) => (niveau === 1 ? !startsWithVowelSound(n.mot) : niveau === 3 ? startsWithVowelSound(n.mot) : true));
    const noun = rng.pick(need(byLevel.length > 0 ? byLevel : nouns, "nom"));
    return {
      famille: "genre-nom",
      objectif,
      niveau,
      consigne: "Choisis : un ou une ?",
      enonce: `___ ${noun.mot}`,
      reponse: { kind: "choix", options: ["un", "une"], correct: noun.genre === "masculin" ? 0 : 1 },
      saisie: "choix",
      visuel: { type: "etiquette_mot", avant: "___", mot: noun.mot },
      erreursConnues: [],
    };
  },
};

const DICTATION_CLASSES = new Set(["nom", "verbe", "adjectif", "adverbe"]);
const dictationCache = new WeakMap<FrenchBank, FrenchWord[]>();

/** Mots qu'on peut dicter seuls, sans ambiguïté. */
export function dictationWords(bank: FrenchBank): FrenchWord[] {
  const cached = dictationCache.get(bank);
  if (cached !== undefined) return cached;
  const nouns = new Set(genderedNouns(bank).map((n) => n.mot));
  // Mots qui se disent comme un autre mot de la liste : écartés (la dictée serait ambiguë).
  const keys = new Map<string, Set<string>>();
  for (const m of bank.mots) {
    const key = soundKey(m.mot);
    const set = keys.get(key) ?? new Set<string>();
    // Graphies traditionnelle et rectifiée (« boîte », « boite ») : un seul mot.
    set.add(withoutAccents(m.mot));
    keys.set(key, set);
  }
  const words = bank.mots.filter((m) => {
    if (!DICTATION_CLASSES.has(m.classe) || !isSingleWord(m.mot)) return false;
    if (m.classe === "nom" && !nouns.has(m.mot)) return false;
    if (m.classe === "adjectif" && m.genre === "féminin") return false;
    return (keys.get(soundKey(m.mot))?.size ?? 0) <= 1;
  });
  dictationCache.set(bank, words);
  return words;
}

const dictee: Family = {
  id: "dictee",
  titre: "Dictée de mots de la liste orthographique (niveau 1 : mots courts ; 3 : mots longs)",
  objectifs: [`${SO}1.2`],
  theme: false,
  francais: true,
  generate({ objectif, niveau, rng, francais }) {
    const bank = bankOf(francais);
    const nouns = new Map(genderedNouns(bank).map((n) => [n.mot, n]));
    const candidates = dictationWords(bank);
    const length = (w: string) => [...w].length;
    const byLevel = candidates.filter((m) => (niveau === 1 ? length(m.mot) <= 5 : niveau === 2 ? length(m.mot) >= 6 && length(m.mot) <= 7 : length(m.mot) >= 8));
    const entry = rng.pick(need(byLevel.length > 0 ? byLevel : candidates, "mot"));
    const noun = entry.classe === "nom" ? nouns.get(entry.mot) : undefined;
    const spellings = spellingsOf(bank, entry);
    const attendus = [...spellings, ...(noun ? spellings.map((s) => `${article(noun)} ${s}`) : [])];
    const letters = [...entry.mot];
    return {
      famille: "dictee",
      objectif,
      niveau,
      consigne: "Écoute bien le mot, puis écris-le.",
      enonce: "Mot de dictée : appuie sur 🔊 pour l'entendre.",
      reponse: mot(attendus),
      saisie: "texte",
      aDire: noun ? `${article(noun)} ${entry.mot}` : entry.mot,
      visuel: { type: "mot_a_trous", cases: letters.map((c, i) => (i === 0 || /['’-]/.test(c) ? c : null)) },
      erreursConnues: [],
    };
  },
};

const plurielNoms: Family = {
  id: "pluriel-noms",
  titre: "Pluriel des noms (+s, s-x-z, -au -eau -eu, -al)",
  objectifs: [`${SO}5.1.1`, `${SO}5.1.2.1`, `${SO}5.1.2.2`, `${SO}5.1.2.3`],
  theme: false,
  francais: true,
  generate({ objectif, niveau, rng, francais }) {
    const nouns = genderedNouns(bankOf(francais))
      .map((n) => ({ noun: n, plural: pluralOf(n.mot) }))
      .filter((x): x is { noun: Noun; plural: Plural } => x.plural !== null);
    const target = RULE_BY_OBJECTIVE[objectif] ?? "general";
    const ofRule = (r: PluralRule) => nouns.filter((x) => x.plural.regle === r);
    // Niveau 1 : la règle de l'objectif seulement ; ensuite, mêlée aux autres pour choisir la règle.
    const rule = niveau === 1 || rng.chance(0.5) ? target : rng.pick((["general", "sxz", "x", "al"] as const).filter((r) => r !== target));
    const pool = ofRule(rule).length > 0 ? ofRule(rule) : ofRule(target).length > 0 ? ofRule(target) : nouns;
    const { noun, plural } = rng.pick(need(pool, "nom"));
    const visuel: VisualSpecInput = {
      type: "etiquette_mot",
      avant: article(noun),
      mot: noun.mot,
      ...(plural.finale ? { surligne: { debut: plural.finale[0], fin: plural.finale[1] } } : {}),
    };
    return {
      famille: "pluriel-noms",
      objectif,
      niveau,
      consigne: "Écris ce nom au pluriel.",
      enonce: `${article(noun)} ${noun.mot} → des ___`,
      reponse: mot([plural.forme, `des ${plural.forme}`]),
      saisie: "texte",
      visuel,
      erreursConnues: pluralErrors(noun.mot, plural),
    };
  },
};

type Tense =
  | "indicatif-present"
  | "indicatif-passe-compose"
  | "indicatif-imparfait"
  | "indicatif-plus-que-parfait"
  | "indicatif-futur-simple"
  | "indicatif-futur-anterieur"
  | "indicatif-conditionnel-present"
  | "indicatif-conditionnel-passe";

/** Noms des temps tels que l'annexe 8 du programme les écrit. */
const TENSE_NAMES: Record<Tense, string> = {
  "indicatif-present": "indicatif présent",
  "indicatif-passe-compose": "indicatif passé composé",
  "indicatif-imparfait": "indicatif imparfait",
  "indicatif-plus-que-parfait": "indicatif plus-que-parfait",
  "indicatif-futur-simple": "indicatif futur simple",
  "indicatif-futur-anterieur": "indicatif futur antérieur",
  "indicatif-conditionnel-present": "indicatif conditionnel présent",
  "indicatif-conditionnel-passe": "indicatif conditionnel passé",
};

const TENSES_BY_LEVEL: Record<Level, Tense[]> = {
  1: ["indicatif-present"],
  2: ["indicatif-imparfait", "indicatif-futur-simple"],
  3: [
    "indicatif-conditionnel-present",
    "indicatif-passe-compose",
    "indicatif-plus-que-parfait",
    "indicatif-futur-anterieur",
    "indicatif-conditionnel-passe",
  ],
};

const withPronoun = (pronom: string, forme: string) => (pronom.endsWith("'") || pronom.endsWith("’") ? `${pronom}${forme}` : `${pronom} ${forme}`);

const conjugaison: Family = {
  id: "conjugaison",
  titre: "Conjugaison des verbes de l'annexe 8 (niveau 1 : présent ; 2 : imparfait, futur simple ; 3 : conditionnel, temps composés)",
  objectifs: [`${CM}1.5.3`],
  theme: false,
  francais: true,
  generate({ objectif, niveau, rng, francais, temps }) {
    const verbs = need(bankOf(francais).verbes, "verbe");
    const available = (levels: Level[]) =>
      verbs.flatMap((v) =>
        levels.flatMap((l) => TENSES_BY_LEVEL[l].filter((t) => v.temps[t] !== undefined).map((t) => ({ verb: v, tense: t }))),
      );
    // Temps demandé par le prof (ex. l'enfant a choisi « le futur ») : seulement s'il est enseigné cette année.
    const asked = temps ? (`indicatif-${temps}` as Tense) : null;
    const choices =
      asked !== null
        ? need(available([1, 2, 3]).filter((c) => c.tense === asked), "verbe à ce temps")
        : available([niveau]).length > 0
          ? available([niveau])
          : available([1, 2, 3]);
    const { verb, tense } = rng.pick(need(choices, "temps"));
    const table = verb.temps[tense];
    if (table === undefined) throw new MissingFrenchData("temps absent");
    const person = rng.int(0, Math.min(table.pronoms.length, table.formes.length) - 1);
    const pronom = table.pronoms[person] ?? "";
    const forme = table.formes[person] ?? "";
    const errors: KnownError[] = [];
    const add = (texte: string, remarque: string) => {
      if (normalizeWord(texte) === normalizeWord(forme) || errors.some((e) => e.texte === texte)) return;
      errors.push({ texte, remarque });
      errors.push({ texte: withPronoun(pronom, texte), remarque });
    };
    table.formes.forEach((f, j) => add(f, `c'est la forme avec « ${table.pronoms[j] ?? ""} » : regarde le pronom`));
    for (const [key, other] of Object.entries(verb.temps) as [Tense, { pronoms: string[]; formes: string[] }][]) {
      if (key !== tense && other.formes[person] !== undefined) add(other.formes[person] ?? "", `c'est le verbe à l'${TENSE_NAMES[key]}`);
    }
    add(verb.infinitif, "c'est l'infinitif : il faut conjuguer le verbe");
    return {
      famille: "conjugaison",
      objectif,
      niveau,
      consigne: `Conjugue le verbe ${verb.infinitif} à l'${TENSE_NAMES[tense]}.`,
      enonce: `${pronom.endsWith("'") ? pronom : `${pronom} `}___ (${verb.infinitif})`,
      reponse: mot([forme, withPronoun(pronom, forme)]),
      saisie: "texte",
      visuel: {
        type: "tableau_conjugaison",
        verbe: verb.infinitif,
        temps: TENSE_NAMES[tense],
        lignes: table.pronoms.map((p, j) => ({ pronom: p, forme: j === person ? null : (table.formes[j] ?? null), surligne: j === person })),
      },
      erreursConnues: errors,
    };
  },
};

/** Adjectifs dont le pluriel est « + s » et le masculin est la forme de la liste. */
function regularAdjectives(bank: FrenchBank, genre: "masculin" | "épicène"): string[] {
  return [
    ...new Set(
      bank.mots
        .filter((m) => m.classe === "adjectif" && m.genre === genre && m.nombre === "singulier" && isPlainWord(m.mot))
        .filter((m) => !/(?:[sxz]|al|eau|eu|au|ou)$/.test(m.mot) && !["tout", "maître", "maitre"].includes(m.mot))
        .map((m) => m.mot),
    ),
  ];
}

const accordsGroupeNom: Family = {
  id: "accords-gn",
  titre: "Accords dans le groupe du nom (déterminant, adjectif)",
  objectifs: [`${AC}1.1.1`, `${AC}1.2.1`],
  theme: false,
  francais: true,
  generate({ objectif, niveau, rng, francais }) {
    const bank = bankOf(francais);
    const nouns = genderedNouns(bank)
      .map((n) => ({ noun: n, plural: pluralOf(n.mot) }))
      .filter((x): x is { noun: Noun; plural: Plural } => x.plural !== null && x.plural.regle !== "sxz");
    if (rng.chance(1 / 3)) return touchReceivers({ objectif, niveau, rng, bank, nouns });
    if (objectif === `${AC}1.1.1`) {
      // Le déterminant reçoit le genre et le nombre du nom. Niveau 3 : le, la, les (sans élision).
      const pool = niveau === 3 ? nouns.filter((x) => !startsWithVowelSound(x.noun.mot)) : nouns;
      const { noun, plural } = rng.pick(need(pool, "nom"));
      const pluriel = niveau > 1 && rng.chance(0.5);
      const options = niveau === 3 ? ["le", "la", "les"] : ["un", "une", "des"];
      const correct = pluriel ? 2 : noun.genre === "masculin" ? 0 : 1;
      const shown = pluriel ? plural.forme : noun.mot;
      return {
        famille: "accords-gn",
        objectif,
        niveau,
        consigne: "Choisis le bon déterminant.",
        enonce: `___ ${shown}`,
        reponse: { kind: "choix", options, correct },
        saisie: "choix",
        visuel: {
          type: "chaine_accords",
          mots: [
            { texte: "___", role: "receveur" },
            { texte: shown, role: "donneur" },
          ],
          trait: `${noun.genre} ${pluriel ? "pluriel" : "singulier"}`,
        },
        erreursConnues: [],
      };
    }
    // L'adjectif reçoit le genre et le nombre du nom. Niveau 1 : nom masculin au pluriel ;
    // niveau 2 : nom féminin au pluriel avec un adjectif épicène ; niveau 3 : mélange, singulier compris.
    const masc = regularAdjectives(bank, "masculin");
    const epicene = regularAdjectives(bank, "épicène");
    const genre: "masculin" | "féminin" = niveau === 1 ? "masculin" : niveau === 2 ? "féminin" : rng.chance(0.5) ? "masculin" : "féminin";
    const pluriel = niveau < 3 || rng.chance(0.6);
    const ofGenre = nouns.filter((x) => x.noun.genre === genre);
    const { noun, plural } = rng.pick(need(ofGenre.length > 0 ? ofGenre : nouns, "nom"));
    // Jamais le même mot comme nom et comme adjectif (« des étrangers étrangers »).
    const adjective = rng.pick(need((noun.genre === "masculin" && masc.length > 0 ? masc : epicene).filter((a) => a !== noun.mot), "adjectif"));
    const det = pluriel ? "des" : article(noun);
    const shown = pluriel ? plural.forme : noun.mot;
    const answer = pluriel ? `${adjective}s` : adjective;
    const errors: KnownError[] = pluriel
      ? [{ texte: adjective, remarque: "le nom est au pluriel : l'adjectif aussi" }]
      : [{ texte: `${adjective}s`, remarque: "le nom est au singulier : on n'ajoute pas de s" }];
    if (noun.genre === "masculin" && !adjective.endsWith("e")) {
      errors.push({ texte: `${adjective}e${pluriel ? "s" : ""}`, remarque: "le nom est masculin : pas de e" });
    }
    return {
      famille: "accords-gn",
      objectif,
      niveau,
      consigne: "Accorde l'adjectif avec le nom.",
      enonce: `${det} ${shown} ___ (${adjective})`,
      reponse: mot([answer]),
      saisie: "texte",
      visuel: {
        type: "chaine_accords",
        mots: [
          { texte: det, role: "receveur" },
          { texte: shown, role: "donneur" },
          { texte: "___", role: "receveur" },
        ],
        trait: `${noun.genre} ${pluriel ? "pluriel" : "singulier"}`,
      },
      erreursConnues: errors,
    };
  },
};

/**
 * Variante à manipuler (phase 4, étape 4) : dans « des chats noirs », l'enfant touche les mots
 * qui reçoivent le genre et le nombre du nom (le déterminant et l'adjectif).
 */
function touchReceivers(args: {
  objectif: string;
  niveau: Level;
  rng: Parameters<Family["generate"]>[0]["rng"];
  bank: FrenchBank;
  nouns: { noun: Noun; plural: Plural }[];
}): ReturnType<Family["generate"]> {
  const { objectif, niveau, rng, bank, nouns } = args;
  const masc = regularAdjectives(bank, "masculin");
  const epicene = regularAdjectives(bank, "épicène");
  const { noun, plural } = rng.pick(need(nouns, "nom"));
  const adjective = rng.pick(need((noun.genre === "masculin" && masc.length > 0 ? masc : epicene).filter((a) => a !== noun.mot), "adjectif"));
  const pluriel = niveau > 1 && rng.chance(0.5);
  const mots = [pluriel ? "des" : article(noun), pluriel ? plural.forme : noun.mot, pluriel ? `${adjective}s` : adjective];
  const [det, nom, adj] = mots as [string, string, string];
  return {
    famille: "accords-gn",
    objectif,
    niveau,
    consigne: "Touche les mots qui reçoivent le genre et le nombre du nom.",
    enonce: mots.join(" "),
    reponse: { kind: "ensemble", elements: mots, attendus: [0, 2] },
    saisie: "manipuler",
    manipulation: { kind: "toucher", mots, donneur: 1 },
    visuel: null,
    erreursConnues: [
      { texte: `${det}, ${nom}, ${adj}`, remarque: `« ${nom} » est le donneur : il donne, il ne reçoit pas` },
      { texte: `${det}, ${nom}`, remarque: `« ${nom} » est le donneur : il donne, il ne reçoit pas` },
      { texte: `${nom}, ${adj}`, remarque: `« ${nom} » est le donneur : il donne, il ne reçoit pas` },
      { texte: nom, remarque: `« ${nom} » est le donneur : il donne, il ne reçoit pas` },
      { texte: det, remarque: "il manque un receveur : regarde l'adjectif" },
      { texte: adj, remarque: "il manque un receveur : regarde le déterminant" },
    ],
  };
}

export const FRENCH_FAMILIES: readonly Family[] = [classesDeMots, genreNom, dictee, plurielNoms, conjugaison, accordsGroupeNom];

/** Un rappel : ces familles ne servent qu'avec les données validées de l'année. */
export function frenchFamilyReady(family: Family, francais: FrenchBank | null): boolean {
  if (!family.francais) return true;
  if (francais === null || francais.mots.length === 0) return false;
  return family.id !== "conjugaison" || francais.verbes.length > 0;
}

