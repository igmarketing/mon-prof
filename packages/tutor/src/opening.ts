import type { Theme } from "@mon-prof/curriculum";
import { addDays, daysBetween, formatDateFr, formatDaysFromNow } from "./calendar";
import type { UpcomingExam } from "./context";
import {
  DIFFICULTY_FRESH_DAYS,
  EN_CLASSE_FRESH_DAYS,
  isFresh,
  latestNote,
  type LearnerInsights,
  type RecentSession,
  type SchoolNote,
  type SchoolNoteKind,
} from "./learner";
import { HUMEUR_INFO } from "./plan";
import {
  type BoardChoice,
  type ChoiceOption,
  type ChoiceValue,
  type Matiere,
  type Opening,
  type OpeningQuestionKey,
  type OpeningTopic,
  type SessionState,
} from "./state";
import type { ChoiceView, ToolEvent, TutorStore } from "./tools";

/**
 * Ouverture guidée de la séance (demande du parent, 2 décembre 2026) : « c'est le prof qui
 * guide l'enfant, pas l'inverse ; l'enfant répond aux questions du prof, toujours avec des
 * choix qu'il peut toucher ». Le code tient l'ordre des questions et prépare leurs boutons à
 * partir de ce qu'il sait (examens, ce que l'enfant a dit de l'école, ses réponses vérifiées,
 * ses dernières séances) ; le prof les pose avec sa voix et réagit aux réponses.
 *
 * 1. Météo de l'humeur (au tableau, dès la salutation dite par le code).
 * 2. Examens qui s'en viennent (toujours) : matière, date et notions, par boutons.
 * 3. Ce qu'il fait en classe en maths, puis en français (si on ne le sait pas depuis 10 jours),
 *    et si c'est facile ou difficile pour lui.
 * 4. Ce qui est difficile pour lui (si on ne le sait pas depuis 14 jours).
 * 5. Le choix du jour : 2 ou 3 propositions classées par le code (examen, difficulté, suite de
 *    la dernière séance, ce qu'il voit en classe, révision), ou la matière puis le thème.
 */

const MATIERE_MOT: Record<Matiere, string> = { mathematique: "maths", francais: "français" };
const MATIERE_ICONE: Record<Matiere, string> = { mathematique: "🔢", francais: "📘" };
const MATIERES_ORDRE: readonly Matiere[] = ["mathematique", "francais"];

/** Une question montrée plus de 2 fois de suite sans réponse est laissée de côté (pas de boucle). */
export const MAX_PRESENTATIONS = 2;
/** Examens assez proches pour en parler à l'ouverture et les proposer d'abord. */
export const EXAM_HORIZON_DAYS = 14;
/** Propositions au choix du jour (plus « Autre chose »). */
export const MAX_SUGGESTIONS = 3;

/** Outils qui commencent le travail : l'ouverture est finie. */
const WORK_TOOLS = ["proposer_exercice", "choisir_notion", "lancer_mini_examen", "changer_etape"] as const;

export interface OpeningInput {
  today: string;
  /** Thèmes offerts de l'année (vide si aucune année validée). */
  themes: readonly Theme[];
  /** Objectifs pour lesquels le code génère des exercices. */
  offered: ReadonlySet<string>;
  exams: readonly UpcomingExam[];
  /** Ce que l'enfant a dit de l'école, les plus récentes d'abord. */
  notes: readonly SchoolNote[];
  insights: LearnerInsights;
  recent: readonly RecentSession[];
  /** Révisions dues (FSRS). */
  revisions: readonly { objectif: string }[];
  titleOf: (objectif: string) => string;
}

export interface Suggestion {
  libelle: string;
  icone: string;
  /** Pourquoi on le propose, pour l'enfant (sous le bouton) et pour le prof. */
  detail: string;
  matiere: Matiere;
  objectifs: string[];
  theme: string | null;
}

export interface OpeningQuestion {
  question: OpeningQuestionKey | "humeur";
  topic: OpeningTopic;
  /** Ce que le tableau écrit au-dessus des boutons. */
  texte: string;
  /** Ce que le prof doit demander (pour le modèle). */
  aDire: string;
  options: Omit<ChoiceOption, "id">[];
  grille: boolean;
}

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------

function themeOf(input: Pick<OpeningInput, "themes">, id: string): Theme | null {
  return input.themes.find((t) => t.id === id) ?? null;
}

/** Objectifs d'un thème pour la notion en cours ou un examen : ceux qui ont des exercices d'abord. */
export function themeObjectives(theme: Theme, offered: ReadonlySet<string>, max = 8): string[] {
  const ids = theme.objectifs.map((o) => o.id);
  return [...ids.filter((id) => offered.has(id)), ...ids.filter((id) => !offered.has(id))].slice(0, max);
}

function themesOf(input: OpeningInput, matiere: Matiere): readonly Theme[] {
  return input.themes.filter((t) => t.matiere === matiere);
}

function opt(libelle: string, icone: string | null, valeur: ChoiceValue, detail: string | null = null): Omit<ChoiceOption, "id"> {
  return { libelle, icone, detail, valeur };
}

const NE_SAIT_PAS = opt("Je ne sais pas", "🤔", { kind: "ne_sait_pas" });

function themeOptions(input: OpeningInput, matiere: Matiere, details: ReadonlyMap<string, string> = new Map()): Omit<ChoiceOption, "id">[] {
  const themes = [...themesOf(input, matiere)];
  // Les thèmes avec une raison (en classe, difficile) d'abord.
  themes.sort((a, b) => Number(details.has(b.id)) - Number(details.has(a.id)));
  return themes.map((t) => opt(t.libelle, t.icone, { kind: "theme", matiere, theme: t.id }, details.get(t.id) ?? null));
}

function weekdayOf(iso: string): string {
  const name = formatDateFr(iso).split(" ")[0] ?? "";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Les 5 prochains jours d'école (lundi à vendredi), pour la date d'un examen. */
export function schoolDayOptions(today: string): Omit<ChoiceOption, "id">[] {
  const out: Omit<ChoiceOption, "id">[] = [];
  for (let i = 1; out.length < 5 && i < 10; i += 1) {
    const day = addDays(today, i);
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    out.push(opt(i === 1 ? "Demain" : weekdayOf(day), "📅", { kind: "date", date: day }, i === 1 ? weekdayOf(day) : null));
  }
  return [...out, opt("Plus tard", "🗓️", { kind: "plus_tard" }), NE_SAIT_PAS];
}

function shortTitle(title: string): string {
  const t = title.replace(/\s*\(.*\)\s*$/, "").trim();
  return t.length > 38 ? `${t.slice(0, 37)}…` : t;
}

function examWhen(exam: UpcomingExam, today: string): string {
  const days = daysBetween(today, exam.date);
  if (days === 0) return "aujourd'hui";
  if (days === 1) return "demain";
  return days < 7 ? (formatDateFr(exam.date).split(" ")[0] ?? "") : `le ${formatDateFr(exam.date).split(" ").slice(1, 3).join(" ")}`;
}

// ---------------------------------------------------------------------------
// Choix du jour : propositions classées par le code
// ---------------------------------------------------------------------------

/**
 * Propositions du jour, dans l'ordre : un examen qui approche ; ce qu'il dit difficile ; ce que
 * le code voit difficile ; la suite de la dernière séance ; ce qu'il voit en classe ; une
 * révision due. Une seule proposition par thème.
 */
export function suggestActivities(input: OpeningInput, max = MAX_SUGGESTIONS): Suggestion[] {
  const out: Suggestion[] = [];
  const usedThemes = new Set<string>();
  const usedObjectives = new Set<string>();
  const themeOfObjective = (objectif: string) => input.themes.find((t) => t.objectifs.some((o) => o.id === objectif)) ?? null;
  const push = (s: Suggestion) => {
    if (out.length >= max) return;
    if (s.theme !== null && usedThemes.has(s.theme)) return;
    if (s.objectifs.every((o) => usedObjectives.has(o))) return;
    out.push(s);
    if (s.theme !== null) usedThemes.add(s.theme);
    for (const o of s.objectifs) usedObjectives.add(o);
  };
  const fromTheme = (theme: Theme, detail: string, icone?: string): Suggestion => ({
    libelle: theme.libelle,
    icone: icone ?? theme.icone,
    detail,
    matiere: theme.matiere,
    objectifs: themeObjectives(theme, input.offered),
    theme: theme.id,
  });
  const fromObjective = (objectif: string, detail: string, icone: string): Suggestion | null => {
    const theme = themeOfObjective(objectif);
    if (theme === null) return null;
    return { libelle: shortTitle(input.titleOf(objectif)), icone, detail, matiere: theme.matiere, objectifs: [objectif], theme: theme.id };
  };

  for (const exam of input.exams) {
    if (daysBetween(input.today, exam.date) > EXAM_HORIZON_DAYS || exam.objectifs.length === 0) continue;
    const ids = exam.objectifs.map((o) => o.id);
    const theme = themeOfObjective(ids[0] as string);
    push({
      libelle: theme !== null ? theme.libelle : `Ton examen de ${MATIERE_MOT[exam.matiere]}`,
      icone: "📝",
      detail: `Ton examen ${examWhen(exam, input.today)}`,
      matiere: exam.matiere,
      objectifs: [...ids.filter((id) => input.offered.has(id)), ...ids.filter((id) => !input.offered.has(id))].slice(0, 8),
      theme: theme?.id ?? null,
    });
  }
  for (const note of input.notes) {
    if (note.kind !== "difficulte" || daysBetween(note.day, input.today) > 30) continue;
    for (const id of note.themes) {
      const theme = themeOf(input, id);
      if (theme !== null) push(fromTheme(theme, "Difficile pour toi", "💪"));
    }
  }
  for (const s of input.insights.difficiles) {
    const suggestion = fromObjective(s.objectif, "On s'y entraîne encore", "💪");
    if (suggestion !== null) push(suggestion);
  }
  const last = input.recent[0];
  if (last !== undefined && daysBetween(last.day, input.today) <= 14) {
    const objectif = last.pratique.at(-1)?.objectif ?? last.focus?.objectifs[0];
    if (objectif !== undefined) {
      const suggestion = fromObjective(objectif, "On continue", "▶️");
      if (suggestion !== null) push(suggestion);
    }
  }
  for (const matiere of MATIERES_ORDRE) {
    const note = latestNote(input.notes, "en_classe", matiere);
    if (note === null || !isFresh(note, input.today, EN_CLASSE_FRESH_DAYS * 2)) continue;
    for (const id of note.themes) {
      const theme = themeOf(input, id);
      if (theme !== null) push(fromTheme(theme, "Comme en classe", "🏫"));
    }
  }
  for (const r of input.revisions) {
    const suggestion = fromObjective(r.objectif, "Une petite révision", "🔁");
    if (suggestion !== null) push(suggestion);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Prochaine question
// ---------------------------------------------------------------------------

function topicOfQuestion(question: OpeningQuestionKey | "humeur", o: Opening): OpeningTopic {
  switch (question) {
    case "humeur":
      return "humeur";
    case "examens":
    case "examen_date":
    case "examen_notions":
      return "examens";
    case "en_classe_mathematique":
    case "en_classe_francais":
      return question;
    case "ressenti":
      return o.suivi?.matiere === "francais" ? "en_classe_francais" : "en_classe_mathematique";
    case "difficultes":
    case "difficultes_theme":
      return "difficultes";
    default:
      return "choix";
  }
}

/** Règle un sujet de l'ouverture (et oublie les questions de suivi qui s'y rattachent). */
export function settleTopic(o: Opening, topic: OpeningTopic): Opening {
  const reglees = o.reglees.includes(topic) ? o.reglees : [...o.reglees, topic];
  switch (topic) {
    case "examens":
      return { ...o, reglees, examen: null };
    case "en_classe_mathematique":
    case "en_classe_francais":
      return { ...o, reglees, grilleClasse: null };
    case "difficultes":
      return { ...o, reglees, difficile: null };
    case "choix":
      return { ...o, reglees, matiere: null, autre: false };
    default:
      return { ...o, reglees };
  }
}

function hasFreshFeeling(input: Pick<OpeningInput, "notes" | "today">, matiere: Matiere | null, theme: string | null): boolean {
  return input.notes.some(
    (n) =>
      (n.kind === "difficulte" || n.kind === "facile") &&
      (matiere === null || n.matiere === matiere) &&
      (theme === null || n.themes.includes(theme)) &&
      isFresh(n, input.today, DIFFICULTY_FRESH_DAYS),
  );
}

/** La prochaine question de l'ouverture, ou null quand elle est finie. */
export function nextOpeningQuestion(state: SessionState, input: OpeningInput): OpeningQuestion | null {
  const o = state.ouverture;
  if (o.finie) return null;
  if (state.humeur === null && !o.reglees.includes("humeur")) return buildQuestion("humeur", state, input);
  if (!o.reglees.includes("examens")) {
    if (o.examen !== null) return buildQuestion(o.examen.date === null ? "examen_date" : "examen_notions", state, input);
    return buildQuestion("examens", state, input);
  }
  if (input.themes.length > 0) {
    if (o.suivi !== null && themeOf(input, o.suivi.theme) !== null) return buildQuestion("ressenti", state, input);
    for (const matiere of MATIERES_ORDRE) {
      const key = `en_classe_${matiere}` as const;
      if (o.reglees.includes(key) || themesOf(input, matiere).length === 0) continue;
      if (o.grilleClasse === matiere || !isFresh(latestNote(input.notes, "en_classe", matiere), input.today, EN_CLASSE_FRESH_DAYS)) {
        return buildQuestion(key, state, input);
      }
    }
    if (!o.reglees.includes("difficultes") && (o.difficile !== null || !hasFreshFeeling(input, null, null))) {
      return buildQuestion(o.difficile !== null ? "difficultes_theme" : "difficultes", state, input);
    }
  }
  if (!o.reglees.includes("choix")) {
    if (o.matiere !== null && themesOf(input, o.matiere).length > 0) return buildQuestion("choix_theme", state, input);
    if (!o.autre && suggestActivities(input).length > 0) return buildQuestion("choix", state, input);
    return buildQuestion("choix_matiere", state, input);
  }
  return null;
}

function buildQuestion(question: OpeningQuestionKey | "humeur", state: SessionState, input: OpeningInput): OpeningQuestion {
  const o = state.ouverture;
  const base = { question, topic: topicOfQuestion(question, o), grille: false } as const;
  switch (question) {
    case "humeur":
      return { ...base, texte: "Comment ça va aujourd'hui ?", aDire: "Demande-lui simplement comment il va : le tableau montre la météo de l'humeur.", options: [] };
    case "examens": {
      const known = input.exams.filter((e) => daysBetween(input.today, e.date) <= EXAM_HORIZON_DAYS);
      const knownText = known.map((e) => `${MATIERE_MOT[e.matiere]} ${examWhen(e, input.today)}`).join(", ");
      return {
        ...base,
        texte: known.length > 0 ? "As-tu un autre examen bientôt ?" : "As-tu un examen bientôt ?",
        aDire:
          known.length > 0
            ? `Rappelle-lui son examen (${knownText}) en quelques mots, puis demande-lui s'il en a un autre bientôt.`
            : "Demande-lui s'il a un examen ou une évaluation bientôt.",
        options: [
          opt("Oui, en français", MATIERE_ICONE.francais, { kind: "examen_matiere", matiere: "francais" }),
          opt("Oui, en maths", MATIERE_ICONE.mathematique, { kind: "examen_matiere", matiere: "mathematique" }),
          opt(known.length > 0 ? "Non, pas d'autre" : "Non, pas d'examen", "🙂", { kind: "aucun_examen" }),
          ...(known.length > 0 ? [] : [NE_SAIT_PAS]),
        ],
      };
    }
    case "examen_date": {
      const matiere = o.examen?.matiere ?? "mathematique";
      return {
        ...base,
        texte: `C'est quand, ton examen de ${MATIERE_MOT[matiere]} ?`,
        aDire: `Demande-lui quand est son examen de ${MATIERE_MOT[matiere]}.`,
        options: schoolDayOptions(input.today),
        grille: true,
      };
    }
    case "examen_notions": {
      const matiere = o.examen?.matiere ?? "mathematique";
      return {
        ...base,
        texte: `Ton examen de ${MATIERE_MOT[matiere]}, c'est sur quoi ?`,
        aDire: `Demande-lui sur quoi porte son examen de ${MATIERE_MOT[matiere]} (il touche un thème).`,
        options: [...themeOptions(input, matiere), NE_SAIT_PAS],
        grille: true,
      };
    }
    case "en_classe_mathematique":
    case "en_classe_francais": {
      const matiere: Matiere = question === "en_classe_francais" ? "francais" : "mathematique";
      const previous = latestNote(input.notes, "en_classe", matiere);
      const previousTheme = previous?.themes[0] !== undefined ? themeOf(input, previous.themes[0]) : null;
      if (previousTheme !== null && o.grilleClasse !== matiere) {
        return {
          ...base,
          texte: `En ${MATIERE_MOT[matiere]}, c'est encore « ${previousTheme.libelle} » en classe ?`,
          aDire: `Demande-lui si, en classe, ils font encore « ${previousTheme.libelle} » en ${MATIERE_MOT[matiere]}.`,
          options: [
            opt("Oui, encore", "👍", { kind: "encore", matiere, theme: previousTheme.id }),
            opt("Non, autre chose", "🔄", { kind: "autre" }),
            NE_SAIT_PAS,
          ],
        };
      }
      const difficult = new Map(
        input.notes
          .filter((n) => n.kind === "difficulte" && n.matiere === matiere)
          .flatMap((n) => n.themes.map((t) => [t, "Difficile pour toi"] as const)),
      );
      return {
        ...base,
        texte: `En ${MATIERE_MOT[matiere]}, vous faites quoi en classe ces temps-ci ?`,
        aDire: `Demande-lui ce qu'ils font en classe en ${MATIERE_MOT[matiere]} ces temps-ci (il touche un thème ou te le dit).`,
        options: [...themeOptions(input, matiere, difficult), NE_SAIT_PAS],
        grille: true,
      };
    }
    case "ressenti": {
      const theme = o.suivi === null ? null : themeOf(input, o.suivi.theme);
      const libelle = theme?.libelle ?? "Ça";
      return {
        ...base,
        texte: `« ${libelle} », c'est comment pour toi ?`,
        aDire: `Demande-lui si « ${libelle} », c'est facile ou difficile pour lui.`,
        options: [
          opt("Ça va bien", "😀", { kind: "ressenti", niveau: "facile" }),
          opt("Un peu difficile", "😐", { kind: "ressenti", niveau: "un_peu" }),
          opt("Difficile", "😣", { kind: "ressenti", niveau: "difficile" }),
        ],
      };
    }
    case "difficultes":
      return {
        ...base,
        texte: "Est-ce que quelque chose est difficile pour toi ?",
        aDire: "Demande-lui si quelque chose est difficile pour lui à l'école en ce moment, en maths ou en français.",
        options: [
          opt("Oui, en maths", MATIERE_ICONE.mathematique, { kind: "difficulte_matiere", matiere: "mathematique" }),
          opt("Oui, en français", MATIERE_ICONE.francais, { kind: "difficulte_matiere", matiere: "francais" }),
          opt("Non, ça va bien", "😎", { kind: "rien" }),
        ],
      };
    case "difficultes_theme": {
      const matiere = o.difficile ?? "mathematique";
      return {
        ...base,
        texte: `Qu'est-ce qui est difficile en ${MATIERE_MOT[matiere]} ?`,
        aDire: `Demande-lui ce qui est difficile pour lui en ${MATIERE_MOT[matiere]}.`,
        options: [...themeOptions(input, matiere), NE_SAIT_PAS],
        grille: true,
      };
    }
    case "choix": {
      const suggestions = suggestActivities(input);
      return {
        ...base,
        texte: "Aujourd'hui, je te propose :",
        aDire: `Propose-lui le choix du jour : nomme tes propositions avec leur raison en quelques mots (${suggestions
          .map((s) => `${s.libelle} : ${s.detail.toLowerCase()}`)
          .join(" ; ")}).`,
        options: [
          ...suggestions.map((s) =>
            opt(s.libelle, s.icone, { kind: "suggestion", matiere: s.matiere, objectifs: s.objectifs, theme: s.theme }, s.detail),
          ),
          opt("Autre chose", "🎲", { kind: "autre" }),
        ],
      };
    }
    case "choix_matiere":
      return {
        ...base,
        texte: "On travaille quoi aujourd'hui ?",
        aDire: "Demande-lui : les maths ou le français aujourd'hui ?",
        options: [
          opt("Les maths", MATIERE_ICONE.mathematique, { kind: "matiere", matiere: "mathematique" }),
          opt("Le français", MATIERE_ICONE.francais, { kind: "matiere", matiere: "francais" }),
        ],
      };
    case "choix_theme": {
      const matiere = o.matiere ?? "mathematique";
      const details = new Map<string, string>();
      const enClasse = latestNote(input.notes, "en_classe", matiere);
      for (const t of enClasse?.themes ?? []) details.set(t, "Comme en classe");
      for (const n of input.notes) {
        if (n.kind === "difficulte" && n.matiere === matiere) for (const t of n.themes) if (!details.has(t)) details.set(t, "Difficile pour toi");
      }
      return {
        ...base,
        texte: `En ${MATIERE_MOT[matiere]}, on pratique quoi ?`,
        aDire: `Demande-lui ce qu'on pratique en ${MATIERE_MOT[matiere]} ; nomme un ou deux thèmes au plus.`,
        options: themeOptions(input, matiere, details),
        grille: true,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Boutons au tableau
// ---------------------------------------------------------------------------

/** Événement du tableau pour des boutons (sans ce qu'ils veulent dire pour le code). */
export function choiceEventOf(choice: BoardChoice): ToolEvent {
  return { kind: "choix", ...choiceViewOf(choice) };
}

/** Ce que l'écran montre d'un choix (sans les valeurs gardées par le code). */
export function choiceViewOf(choice: BoardChoice): ChoiceView {
  return {
    id: choice.id,
    question: choice.question,
    grille: choice.grille,
    options: choice.options.map((o) => ({ id: o.id, libelle: o.libelle, icone: o.icone, detail: o.detail })),
  };
}

/** Met des boutons au tableau (ils remplacent les précédents). */
export function withChoice(
  state: SessionState,
  source: BoardChoice["source"],
  question: { texte: string; options: Omit<ChoiceOption, "id">[]; grille: boolean; ouverture: OpeningQuestionKey | null },
): { state: SessionState; choice: BoardChoice } {
  const numero = state.choixNumero + 1;
  const choice: BoardChoice = {
    id: `choix-${numero}`,
    question: question.texte,
    source,
    ouverture: question.ouverture,
    grille: question.grille || question.options.length > 4,
    options: question.options.map((o, i) => ({ ...o, id: `o${i + 1}` })),
  };
  return { state: { ...state, choix: choice, choixNumero: numero }, choice };
}

/** Boutons d'une question du prof (`proposer_choix`) : ses choix, ou ceux que le code prépare. */
export function profChoiceOptions(
  args: { type: "libre" | "themes" | "date_examen" | "matiere"; matiere?: Matiere | undefined; options?: { libelle: string; icone?: string | undefined }[] | undefined },
  input: OpeningInput | null,
  today: string,
): { ok: true; options: Omit<ChoiceOption, "id">[] } | { ok: false; erreur: string } {
  switch (args.type) {
    case "libre":
      if (args.options === undefined) return { ok: false, erreur: "Donne 2 à 4 choix dans options (type « libre »)." };
      return { ok: true, options: args.options.map((o) => opt(o.libelle, o.icone ?? null, { kind: "libre" })) };
    case "themes": {
      if (args.matiere === undefined) return { ok: false, erreur: "Donne la matière (type « themes »)." };
      if (input === null || themesOf(input, args.matiere).length === 0) {
        return { ok: false, erreur: "Aucun thème validé pour son année dans cette matière : propose tes propres choix (type « libre »)." };
      }
      return { ok: true, options: [...themeOptions(input, args.matiere), NE_SAIT_PAS] };
    }
    case "date_examen":
      return { ok: true, options: schoolDayOptions(today) };
    case "matiere":
      return {
        ok: true,
        options: [
          opt("Les maths", MATIERE_ICONE.mathematique, { kind: "matiere", matiere: "mathematique" }),
          opt("Le français", MATIERE_ICONE.francais, { kind: "matiere", matiere: "francais" }),
        ],
      };
  }
}

export interface ChoiceEnv {
  today: string;
  store: Pick<TutorStore, "saveExam" | "saveSchoolNote">;
  themes: readonly Theme[];
  offered: ReadonlySet<string>;
  /** Notes déjà connues (pour ne pas redemander le ressenti d'un thème dit récemment). */
  notes: readonly SchoolNote[];
}

export interface AppliedChoice {
  state: SessionState;
  /** Ce que l'enfant a touché (texte de son message dans l'historique). */
  libelle: string;
  /** Ce que le clic veut dire, pour le prof. */
  bouton: string;
}

/**
 * L'enfant a touché un bouton. Pour l'ouverture, le code note la réponse lui-même (examen,
 * ce qu'il voit en classe, ce qui est difficile, choix du jour) ; pour les boutons du prof, il
 * dit au prof ce que le bouton veut dire. Rend null pour un bouton qui n'est plus au tableau.
 */
export async function applyChoiceClick(state: SessionState, choiceId: string, optionId: string, env: ChoiceEnv): Promise<AppliedChoice | null> {
  const choice = state.choix;
  if (choice === null || choice.id !== choiceId) return null;
  const option = choice.options.find((o) => o.id === optionId);
  if (option === undefined) return null;
  const libelle = `${option.icone !== null ? `${option.icone} ` : ""}${option.libelle}`;
  let next: SessionState = { ...state, choix: null };
  const touched = `Il a touché « ${libelle} »`;
  const v = option.valeur;
  const themeLabel = (id: string) => themeOf(env, id)?.libelle ?? id;
  const saveNote = async (kind: SchoolNoteKind, matiere: Matiere, themes: string[], note: string | null) => {
    await env.store.saveSchoolNote?.({ kind, matiere, themes, objectifs: [], note });
  };

  if (choice.source === "pause") {
    return { state: next, libelle, bouton: `${touched} : sa pause bouge est finie. Félicite-le en une phrase, puis reprends le travail.` };
  }

  if (choice.source === "prof") {
    const details =
      v.kind === "theme"
        ? ` (thème ${v.theme} ; objectifs : ${(() => {
            const theme = themeOf(env, v.theme);
            return theme === null ? "aucun" : themeObjectives(theme, env.offered, 6).join(", ");
          })()})`
        : v.kind === "date"
          ? ` (date : ${v.date}, ${formatDateFr(v.date)}, ${formatDaysFromNow(daysBetween(env.today, v.date))})`
          : v.kind === "matiere"
            ? ` (matière : ${MATIERE_MOT[v.matiere]})`
            : "";
    return { state: next, libelle, bouton: `${touched}${details}, à ta question « ${choice.question} ».` };
  }

  let o = next.ouverture;
  const question = choice.ouverture;
  let bouton = `${touched}.`;
  switch (v.kind) {
    case "examen_matiere":
      o = { ...o, examen: { matiere: v.matiere, date: null } };
      bouton = `${touched} : il a un examen de ${MATIERE_MOT[v.matiere]}.`;
      break;
    case "aucun_examen":
      o = settleTopic(o, "examens");
      bouton = `${touched} : pas d'examen annoncé.`;
      break;
    case "date":
      if (o.examen !== null) o = { ...o, examen: { ...o.examen, date: v.date } };
      bouton = `${touched} : son examen est ${formatDateFr(v.date)} (${formatDaysFromNow(daysBetween(env.today, v.date))}).`;
      break;
    case "plus_tard": {
      const matiere = o.examen?.matiere ?? "mathematique";
      o = settleTopic(o, "examens");
      bouton = `${touched} : son examen de ${MATIERE_MOT[matiere]} est dans plus d'une semaine. S'il connaît la date, il peut te la dire ; enregistre-le alors (enregistrer_examen). Sinon, passe à la suite.`;
      break;
    }
    case "theme": {
      const theme = themeOf(env, v.theme);
      if (question === "examen_notions" && o.examen !== null && o.examen.date !== null && theme !== null) {
        await env.store.saveExam({
          date: o.examen.date,
          matiere: v.matiere,
          description: `Examen de ${MATIERE_MOT[v.matiere]} : ${theme.libelle} (dit au tableau)`,
          objectifs: themeObjectives(theme, env.offered, 12),
          notionsSansObjectif: [],
        });
        bouton = `${touched} : examen enregistré, ${MATIERE_MOT[v.matiere]}, ${formatDateFr(o.examen.date)} (${formatDaysFromNow(
          daysBetween(env.today, o.examen.date),
        )}), sur « ${theme.libelle} ». On le préparera ensemble.`;
        o = settleTopic(o, "examens");
      } else if ((question === "en_classe_mathematique" || question === "en_classe_francais") && theme !== null) {
        await saveNote("en_classe", v.matiere, [theme.id], null);
        o = settleTopic(o, question);
        if (!hasFreshFeeling(env, v.matiere, theme.id)) o = { ...o, suivi: { matiere: v.matiere, theme: theme.id } };
        bouton = `${touched} : en classe, en ${MATIERE_MOT[v.matiere]}, ils font « ${theme.libelle} ».`;
      } else if (question === "difficultes_theme" && theme !== null) {
        await saveNote("difficulte", v.matiere, [theme.id], null);
        o = settleTopic(o, "difficultes");
        bouton = `${touched} : il trouve « ${theme.libelle} » difficile en ${MATIERE_MOT[v.matiere]}. On s'y entraînera doucement.`;
      } else if (question === "choix_theme" && theme !== null) {
        const objectifs = themeObjectives(theme, env.offered);
        next = { ...next, focus: { matiere: v.matiere, objectifs }, choixDuJour: { libelle: theme.libelle, matiere: v.matiere, objectifs } };
        o = settleTopic(o, "choix");
        bouton = `${touched} : choix du jour, « ${theme.libelle} » en ${MATIERE_MOT[v.matiere]}.`;
      }
      break;
    }
    case "encore": {
      await saveNote("en_classe", v.matiere, [v.theme], "encore");
      const key = v.matiere === "francais" ? "en_classe_francais" : "en_classe_mathematique";
      o = settleTopic(o, key);
      if (!hasFreshFeeling(env, v.matiere, v.theme)) o = { ...o, suivi: { matiere: v.matiere, theme: v.theme } };
      bouton = `${touched} : en classe, en ${MATIERE_MOT[v.matiere]}, c'est encore « ${themeLabel(v.theme)} ».`;
      break;
    }
    case "autre":
      if (question === "en_classe_mathematique" || question === "en_classe_francais") {
        o = { ...o, grilleClasse: question === "en_classe_francais" ? "francais" : "mathematique" };
        bouton = `${touched} : en classe, ils font autre chose maintenant.`;
      } else {
        o = { ...o, autre: true, matiere: null };
        bouton = `${touched} : il préfère autre chose que tes propositions. C'est correct : on choisit la matière, puis le thème.`;
      }
      break;
    case "ressenti": {
      const suivi = o.suivi;
      if (suivi !== null) {
        await saveNote(v.niveau === "facile" ? "facile" : "difficulte", suivi.matiere, [suivi.theme], v.niveau === "un_peu" ? "un peu difficile" : null);
        bouton = `${touched} : « ${themeLabel(suivi.theme)} », pour lui, ${
          v.niveau === "facile" ? "ça va bien" : v.niveau === "un_peu" ? "c'est un peu difficile" : "c'est difficile"
        }.`;
      }
      o = { ...o, suivi: null };
      break;
    }
    case "difficulte_matiere":
      o = { ...o, difficile: v.matiere };
      bouton = `${touched} : quelque chose est difficile en ${MATIERE_MOT[v.matiere]}.`;
      break;
    case "rien":
      for (const matiere of MATIERES_ORDRE) await saveNote("facile", matiere, [], "rien de difficile");
      o = settleTopic(o, "difficultes");
      bouton = `${touched} : rien de difficile en ce moment.`;
      break;
    case "matiere":
      o = { ...o, matiere: v.matiere };
      bouton = `${touched} : aujourd'hui, ${v.matiere === "francais" ? "le français" : "les maths"}.`;
      break;
    case "suggestion":
      next = {
        ...next,
        focus: { matiere: v.matiere, objectifs: v.objectifs },
        choixDuJour: { libelle: option.libelle, matiere: v.matiere, objectifs: v.objectifs },
      };
      o = settleTopic(o, "choix");
      bouton = `${touched}${option.detail !== null ? ` (${option.detail.toLowerCase()})` : ""} : c'est le choix du jour.`;
      break;
    case "ne_sait_pas":
      if (question === "examens") {
        o = settleTopic(o, "examens");
        bouton = `${touched} : il ne sait pas s'il a un examen.`;
      } else if (question === "examen_date") {
        const matiere = o.examen?.matiere ?? "mathematique";
        o = settleTopic(o, "examens");
        bouton = `${touched} : il ne sait pas quand est son examen de ${MATIERE_MOT[matiere]}. Dis-lui de demander la date à son enseignant ou à ses parents, sans insister.`;
      } else if (question === "examen_notions" && o.examen !== null && o.examen.date !== null) {
        await env.store.saveExam({
          date: o.examen.date,
          matiere: o.examen.matiere,
          description: `Examen de ${MATIERE_MOT[o.examen.matiere]} (notions pas encore connues)`,
          objectifs: [],
          notionsSansObjectif: [],
        });
        bouton = `${touched} : examen de ${MATIERE_MOT[o.examen.matiere]} enregistré pour ${formatDateFr(o.examen.date)}, sans savoir sur quoi. Propose-lui de regarder son agenda ou de demander à son enseignant.`;
        o = settleTopic(o, "examens");
      } else if (question === "en_classe_mathematique" || question === "en_classe_francais") {
        const matiere: Matiere = question === "en_classe_francais" ? "francais" : "mathematique";
        await saveNote("en_classe", matiere, [], "ne sait pas");
        o = settleTopic(o, question);
        bouton = `${touched} : il ne sait pas ce qu'ils font en classe en ${MATIERE_MOT[matiere]}. C'est correct.`;
      } else {
        o = settleTopic(o, topicOfQuestion(question ?? "choix", o));
      }
      break;
    case "libre":
      break;
  }
  // Le choix du jour est la dernière question : l'ouverture est finie, on travaille.
  if (o.reglees.includes("choix")) o = { ...o, finie: true, enCours: null };
  return { state: { ...next, ouverture: o }, libelle, bouton };
}

// ---------------------------------------------------------------------------
// Après le tour du prof
// ---------------------------------------------------------------------------

/** La question à laquelle un message libre de l'enfant répond (ouverture en cours), ou null. */
export function pendingOpeningQuestion(state: SessionState): OpeningQuestionKey | "humeur" | null {
  const o = state.ouverture;
  if (o.finie) return null;
  if (o.enCours !== null) return o.enCours.question;
  return state.humeur === null && !o.reglees.includes("humeur") ? "humeur" : null;
}

/**
 * Fin du tour : l'ouverture avance. Un message libre qui répond à la question en cours la règle
 * (sauf détour, ou si le prof a mis ses propres boutons) ; le travail qui commence la termine ;
 * sinon, le code met au tableau les boutons de la question suivante (que le prof vient de poser).
 */
export function settleOpeningAfterTurn(
  state: SessionState,
  input: OpeningInput,
  turn: { voiceAnswerTo: OpeningQuestionKey | "humeur" | null; calledTools: ReadonlySet<string> },
): { state: SessionState; event: ToolEvent | null } {
  let o = state.ouverture;
  if (o.finie) return { state, event: null };
  const closeOpening = (s: SessionState): SessionState => ({
    ...s,
    ouverture: { ...s.ouverture, finie: true, enCours: null },
    choix: s.choix?.source === "ouverture" ? null : s.choix,
  });
  if (WORK_TOOLS.some((t) => turn.calledTools.has(t))) return { state: closeOpening(state), event: null };
  if (turn.voiceAnswerTo !== null && !turn.calledTools.has("noter_detour") && !turn.calledTools.has("proposer_choix")) {
    o = turn.voiceAnswerTo === "ressenti" ? { ...o, suivi: null } : settleTopic(o, topicOfQuestion(turn.voiceAnswerTo, o));
  }
  let current: SessionState = { ...state, ouverture: o };
  // Les boutons du prof restent au tableau : la suite de l'ouverture attendra sa réponse.
  if (turn.calledTools.has("proposer_choix")) return { state: { ...current, ouverture: { ...o, enCours: null } }, event: null };
  for (let guard = 0; guard < 8; guard += 1) {
    const next = nextOpeningQuestion(current, input);
    if (next === null) return { state: closeOpening(current), event: null };
    if (next.question === "humeur") return { state: { ...current, choix: null }, event: null };
    const repeated = current.ouverture.enCours?.question === next.question ? current.ouverture.enCours.fois : 0;
    if (repeated >= MAX_PRESENTATIONS) {
      // Montrée deux fois sans réponse : on la laisse de côté plutôt que de tourner en rond.
      const skipped = next.question === "ressenti" ? { ...current.ouverture, suivi: null } : settleTopic(current.ouverture, next.topic);
      current = { ...current, ouverture: { ...skipped, enCours: null } };
      continue;
    }
    const placed = withChoice(current, "ouverture", { texte: next.texte, options: next.options, grille: next.grille, ouverture: next.question });
    return {
      state: { ...placed.state, ouverture: { ...placed.state.ouverture, enCours: { question: next.question, fois: repeated + 1 } } },
      event: choiceEventOf(placed.choice),
    };
  }
  return { state: closeOpening(current), event: null };
}

// ---------------------------------------------------------------------------
// Ce que le prof reçoit à chaque tour de l'ouverture
// ---------------------------------------------------------------------------

const TOPIC_LABEL: Record<OpeningTopic, string> = {
  humeur: "la météo",
  examens: "les examens",
  en_classe_mathematique: "en classe en maths",
  en_classe_francais: "en classe en français",
  difficultes: "ce qui est difficile",
  choix: "le choix du jour",
};

/** Sujets qui restent après la question donnée (pour que le prof sache où il s'en va). */
function remainingTopics(state: SessionState, input: OpeningInput, after: OpeningTopic | null): string[] {
  const out: string[] = [];
  let s: SessionState = after === null ? state : { ...state, ouverture: settleTopic(state.ouverture, after) };
  for (let guard = 0; guard < 8; guard += 1) {
    const next = nextOpeningQuestion(s, input);
    if (next === null) break;
    if (!out.includes(TOPIC_LABEL[next.topic])) out.push(TOPIC_LABEL[next.topic]);
    s = { ...s, ouverture: next.question === "ressenti" ? { ...s.ouverture, suivi: null } : settleTopic(s.ouverture, next.topic) };
  }
  return out;
}

/** Section « Ouverture de la séance » de l'état du moment (vide quand elle est finie). */
export function renderOpening(
  state: SessionState,
  input: OpeningInput,
  latest: { bouton: string | null; voiceAnswerTo: OpeningQuestionKey | "humeur" | null },
): string[] {
  const o = state.ouverture;
  if (o.finie && latest.bouton === null) return [];
  const lines = ["", "# Ouverture de la séance (c'est toi qui guides : il répond en touchant un bouton ou en parlant)", ""];
  const done = o.reglees.filter((t) => t !== "humeur").map((t) => TOPIC_LABEL[t]);
  if (state.humeur !== null) done.unshift(`météo ${HUMEUR_INFO[state.humeur].icone} ${HUMEUR_INFO[state.humeur].libelle}`);
  lines.push(`- Déjà fait : ${done.length > 0 ? done.join(" ; ") : "rien encore"}.`);
  if (latest.bouton !== null) lines.push(`- ${latest.bouton}`);
  // Premier tour du prof, juste après la météo : le moment du rituel d'accueil.
  if (state.humeur !== null && o.reglees.every((t) => t === "humeur") && o.enCours === null && o.examen === null) {
    lines.push(
      "- C'est ta première réponse de la séance : réagis à sa météo, et si ta section « Mémoire » contient un souvenir personnel (un intérêt, un animal, ce qu'il t'a raconté), glisses-en un en une phrase, sans poser de question dessus. Puis pose la question de l'ouverture.",
    );
  }

  let preview: SessionState = state;
  if (latest.voiceAnswerTo !== null && latest.voiceAnswerTo !== "humeur") {
    const asked = buildQuestion(latest.voiceAnswerTo, state, input);
    lines.push(
      `- Il vient de te répondre en parlant, à ta question « ${asked.texte} ». Si c'est une réponse, note ce qu'elle t'apprend (examen : enregistrer_examen avec ses thèmes ; en classe ou difficulté : noter_ecole), puis réagis en une phrase. S'il parle d'autre chose, réponds brièvement (noter_detour) et repose ta question.`,
    );
    preview = {
      ...state,
      ouverture: latest.voiceAnswerTo === "ressenti" ? { ...o, suivi: null } : settleTopic(o, topicOfQuestion(latest.voiceAnswerTo, o)),
    };
  } else if (latest.voiceAnswerTo === "humeur") {
    preview = { ...state, ouverture: settleTopic(o, "humeur") };
  }

  const next = o.finie ? null : nextOpeningQuestion(preview, input);
  if (next === null) {
    const focus = state.focus;
    lines.push(
      `- L'ouverture est finie.${focus !== null ? ` Choix du jour : ${[...new Set(focus.objectifs.map(input.titleOf))].slice(0, 3).join(", ")}.` : ""}`,
      "- Maintenant : annonce le plan en une phrase (« On commence par un petit réchauffement, puis… »), puis lance tout de suite le réchauffement : changer_etape (rechauffement) et proposer_exercice au niveau 1 (liste « Réchauffement », sinon un exercice facile du choix du jour). Sans exercice du code pour ce choix : choisir_notion, puis explique avec un visuel.",
    );
    return lines;
  }
  if (next.question === "humeur") {
    lines.push(`- Sa météo n'est pas choisie : ${next.aDire}`);
    return lines;
  }
  const labels = next.options.map((op) => `${op.icone ?? ""} ${op.libelle}`.trim());
  lines.push(
    `- Question à poser maintenant, à la fin de ta réponse : « ${next.texte} » (${next.aDire})`,
    `  Le code met les boutons au tableau : ${labels.join(" · ")}. Ne les lis pas tous (nommes-en deux au plus). Le tableau dit déjà « Touche ta réponse » : inutile de le répéter à chaque fois.`,
  );
  const after = remainingTopics(preview, input, next.topic);
  if (after.length > 0) lines.push(`- Ensuite : ${after.join(", ")}. Une seule question par tour.`);
  lines.push(
    "- Règles de l'ouverture : réagis d'abord à sa réponse en une phrase, puis pose la question. Jamais de question ouverte comme « qu'est-ce que tu veux faire ? » : les boutons le guident. Ne lance pas d'exercice avant la fin de l'ouverture, sauf s'il le demande.",
  );
  return lines;
}

// ---------------------------------------------------------------------------
// Salutation (dite par le code, tout de suite, avant la météo)
// ---------------------------------------------------------------------------

/**
 * La première phrase de la séance : dite par le code dès que l'enfant appuie sur « On commence »,
 * pendant que le tableau montre la météo. Le prof (le modèle) parle seulement après la météo :
 * plus de réponse qui arrive avant que l'enfant ait choisi.
 */
export function greetingLine(child: { prenom: string; tutorName: string; tutorFemme: boolean }, firstSession: boolean, today: string): string {
  if (firstSession) {
    return `Bonjour ${child.prenom} ! Moi, c'est ${child.tutorName}. Comment tu te sens aujourd'hui ?`;
  }
  const variants = [
    `Salut ${child.prenom} ! ${child.tutorFemme ? "Contente" : "Content"} de te revoir. Comment tu te sens aujourd'hui ?`,
    `Allô ${child.prenom} ! Je suis ${child.tutorFemme ? "contente" : "content"} que tu sois là. Comment ça va aujourd'hui ?`,
    `Rebonjour ${child.prenom} ! Comment tu te sens aujourd'hui ?`,
  ];
  const day = Number(today.slice(8, 10));
  return variants[day % variants.length] as string;
}
