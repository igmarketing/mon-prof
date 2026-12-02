"use client";

// Entrée sans accès au disque : ce composant tourne dans le navigateur.
import { HUMEUR_INFO, HUMEURS, type Humeur } from "@mon-prof/tutor/plan";
import type { Manipulation, VisualSpec } from "@mon-prof/visuals";
import { Visual } from "@mon-prof/visuals/components";
import { Manipulate } from "@mon-prof/visuals/interactive";
import { useRef, useState } from "react";
import { CheckIcon, LightbulbIcon } from "@/components/icons";
import type { PlanView } from "@/lib/speech/types";
import { isAnswered, manipulationKey, showsManipulation } from "@/lib/tutor/board-state";

/**
 * Tableau, partagé par l'écran de séance de l'enfant et le prototype : l'exercice en cours avec
 * un pavé numérique, des boutons, un clavier avec les accents ou une manipulation, le bouton 🔊
 * d'une dictée, le visuel du moment, la météo et les étapes de la séance. Rétroaction immédiate
 * et jamais punitive : vert pour une réussite, orange chaud « Presque ! » pour une erreur, jamais
 * de X rouge (docs/design-ui.md).
 */

export interface BoardExercise {
  id: string;
  consigne: string;
  enonce: string;
  saisie: "pave" | "fraction" | "choix" | "texte" | "manipuler";
  choix: string[] | null;
  niveau: 1 | 2 | 3;
  /** Dictée : bouton 🔊 pour entendre le mot. */
  ecoute: boolean;
  /** Ce que l'enfant manipule pour répondre (colorier, placer, construire, ranger, toucher). */
  manipulation: Manipulation | null;
  /** Visuel qui fait partie de la question (la figure à nommer) ; absent ou null = aucun. */
  illustration?: VisualSpec | null;
  /** Question d'un mini-examen (« 3 sur 5 ») : une seule chance, pas de « Essaie encore ». */
  examen: { numero: number; total: number } | null;
  /** Exercice de français : écrit en Andika. */
  francais: boolean;
  statut: "attente" | "juste" | "faux";
  tentatives: number;
}

/** Boutons du prof au tableau (ouverture guidée ou question de choix). */
export interface BoardChoiceView {
  id: string;
  question: string;
  /** Grille de thèmes, en images. */
  grille: boolean;
  options: { id: string; libelle: string; icone: string | null; detail: string | null }[];
  /** L'enfant a répondu (bouton touché, ou « voix » s'il a parlé) : les boutons attendent la suite. */
  touched: string | null;
}

export interface BoardState {
  exercise: BoardExercise | null;
  /** Visuel du moment ; `step` : étapes montrées (null = tout). */
  visual: { spec: VisualSpec; description: string; etapes: number; step: number | null } | null;
  /** Boutons de choix ; absent ou null = aucun. */
  choice?: BoardChoiceView | null;
}

export const EMPTY_BOARD: BoardState = { exercise: null, visual: null, choice: null };

const DIGITS = ["7", "8", "9", "4", "5", "6", "1", "2", "3"] as const;

function Pad({ fraction, disabled, onSubmit }: { fraction: boolean; disabled: boolean; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState("");
  const extra = fraction ? "/" : ",";
  const press = (key: string) =>
    setValue((current) => {
      if (current.length >= 12) return current;
      if ((key === "," || key === "/") && (current === "" || current.includes(key))) return current;
      return current + key;
    });
  const submit = () => {
    if (value === "" || disabled) return;
    onSubmit(value);
    setValue("");
  };
  const key = "flex h-12 items-center justify-center rounded-xl bg-bg text-xl font-semibold shadow-sm active:scale-95";
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value.replace(fraction ? /[^0-9/]/g : /[^0-9,.]/g, "").slice(0, 12))}
        inputMode="decimal"
        aria-label="Ta réponse"
        placeholder="?"
        className="h-14 w-32 rounded-2xl border-2 border-primary/40 bg-white text-center text-3xl font-semibold"
      />
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Pavé numérique">
        {DIGITS.slice(0, 3).map((d) => (
          <button key={d} type="button" className={`${key} w-12`} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={`${key} w-12 text-lg`} onClick={() => setValue((v) => v.slice(0, -1))} aria-label="Effacer">
          ⌫
        </button>
        {DIGITS.slice(3, 6).map((d) => (
          <button key={d} type="button" className={`${key} w-12`} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={`${key} w-12`} onClick={() => press(extra)} aria-label={fraction ? "Barre de fraction" : "Virgule"}>
          {extra}
        </button>
        {DIGITS.slice(6).map((d) => (
          <button key={d} type="button" className={`${key} w-12`} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={`${key} w-12`} onClick={() => press("0")}>
          0
        </button>
        <button
          type="submit"
          disabled={value === "" || disabled}
          className="col-span-4 h-11 rounded-xl bg-primary text-lg font-semibold text-white shadow-sm disabled:opacity-40"
        >
          OK
        </button>
      </div>
    </form>
  );
}

const ACCENTS = ["é", "è", "ê", "ë", "à", "â", "ç", "î", "ï", "ô", "û", "ù", "œ"] as const;

/** Clavier pour écrire un mot (français) : champ sans correcteur, lettres accentuées à un clic. */
function WordInput({ disabled, onSubmit }: { disabled: boolean; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const insert = (letter: string) => {
    const el = input.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = (value.slice(0, start) + letter + value.slice(end)).slice(0, 40);
    setValue(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + letter.length, start + letter.length);
    });
  };
  const submit = () => {
    if (value.trim() === "" || disabled) return;
    onSubmit(value.trim());
    setValue("");
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, 40))}
          lang="fr-CA"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Ta réponse"
          placeholder="Écris ici"
          className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-primary/40 bg-white px-4 text-3xl font-semibold"
        />
        <button
          type="submit"
          disabled={value.trim() === "" || disabled}
          className="h-14 rounded-2xl bg-primary px-6 text-lg font-semibold text-white shadow-sm disabled:opacity-40"
        >
          OK
        </button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Lettres accentuées">
        {ACCENTS.map((letter) => (
          <button
            key={letter}
            type="button"
            onClick={() => insert(letter)}
            aria-label={`Ajouter ${letter}`}
            className="h-11 w-11 rounded-xl bg-bg text-xl font-semibold shadow-sm active:scale-95"
          >
            {letter}
          </button>
        ))}
      </div>
    </form>
  );
}

function Feedback({ exercise }: { exercise: BoardExercise }) {
  if (exercise.statut === "juste") {
    return (
      <p role="status" className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border-2 border-success bg-success-bg px-4 py-1 text-lg font-semibold text-success-ink">
        <CheckIcon width={20} height={20} /> Juste !
      </p>
    );
  }
  if (exercise.statut === "faux") {
    return (
      <p role="status" className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border-2 border-almost bg-almost-bg px-4 py-1 text-lg font-semibold text-almost-ink">
        <LightbulbIcon width={20} height={20} />
        {exercise.examen !== null ? "Noté ! On la revoit à la fin." : "Presque ! Essaie encore."}
      </p>
    );
  }
  return <p role="status" className="sr-only" />;
}

/** Exercice en cours : consigne, énoncé, pavé ou boutons, rétroaction immédiate. */
export function ExerciseCard({
  exercise,
  busy,
  onAnswer,
  onListen,
  plain = false,
}: {
  exercise: BoardExercise | null;
  busy: boolean;
  onAnswer: (exerciseId: string, value: string) => void;
  /** Dictée : fait entendre le mot. */
  onListen: (exerciseId: string) => void;
  /** Déjà dans le tableau de l'écran de séance : sans carte autour. */
  plain?: boolean;
}) {
  if (exercise === null) return null;
  // Mini-examen : une seule chance ; après la réponse, on attend la question suivante.
  const answered = isAnswered(exercise);
  return (
    <section aria-label="Exercice" className={`flex shrink-0 flex-col gap-3 ${plain ? "" : "rounded-3xl bg-surface p-4 shadow-sm"}`}>
      {exercise.examen !== null && (
        <div className="flex items-center gap-3">
          <p className="font-semibold">
            Mini-examen : question {exercise.examen.numero} sur {exercise.examen.total}
          </p>
          <ol aria-hidden="true" className="flex gap-1">
            {Array.from({ length: exercise.examen.total }, (_, i) => (
              <li
                key={i}
                className={`h-3 w-3 rounded-full ${
                  i < exercise.examen!.numero - 1 || (i === exercise.examen!.numero - 1 && answered) ? "bg-primary" : i === exercise.examen!.numero - 1 ? "bg-primary/40" : "bg-bg"
                }`}
              />
            ))}
          </ol>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-ink-soft">{exercise.consigne}</p>
        <Feedback exercise={exercise} />
      </div>
      {exercise.ecoute ? (
        <button
          type="button"
          onClick={() => onListen(exercise.id)}
          className="flex h-16 items-center gap-3 self-start rounded-2xl bg-primary/10 px-5 text-2xl font-semibold text-primary shadow-sm active:scale-95"
        >
          <span aria-hidden="true">🔊</span> Écouter le mot
        </button>
      ) : (
        <p className={`text-3xl font-semibold leading-snug ${exercise.francais ? "font-read" : ""}`}>{exercise.enonce}</p>
      )}
      {exercise.illustration !== undefined && exercise.illustration !== null && (
        <div className="flex w-full justify-center [--visual-max-h:30vh]">
          <div className="w-full max-w-md">
            <Visual spec={exercise.illustration} />
          </div>
        </div>
      )}
      {exercise.manipulation !== null ? (
        // Réussie, la manipulation reste au tableau, figée : l'enfant voit ce qu'il a fait de juste.
        showsManipulation(exercise) && (
          <Manipulate
            key={manipulationKey(exercise)}
            m={exercise.manipulation}
            disabled={busy || answered}
            onSubmit={(value) => onAnswer(exercise.id, value)}
          />
        )
      ) : (
        !answered &&
        (exercise.saisie === "texte" ? (
          <WordInput key={`${exercise.id}-${exercise.tentatives}`} disabled={busy} onSubmit={(value) => onAnswer(exercise.id, value)} />
        ) : exercise.saisie === "choix" && exercise.choix !== null ? (
          <div className="flex flex-wrap gap-3" role="group" aria-label="Choix de réponse">
            {exercise.choix.map((option) => (
              <button
                key={option}
                type="button"
                disabled={busy}
                onClick={() => onAnswer(exercise.id, option)}
                className="h-16 min-w-24 rounded-2xl bg-bg px-6 text-2xl font-semibold shadow-sm disabled:opacity-40"
              >
                {option}
              </button>
            ))}
          </div>
        ) : (
          <Pad
            key={`${exercise.id}-${exercise.tentatives}`}
            fraction={exercise.saisie === "fraction"}
            disabled={busy}
            onSubmit={(value) => onAnswer(exercise.id, value)}
          />
        ))
      )}
    </section>
  );
}

/**
 * Étapes de la séance (phase 4, étape 5) : où on en est, sans compte à rebours ; une étoile par
 * étape faite ; la semaine avec une étoile les jours pratiqués (manquer un jour ne fait rien perdre).
 */
export function SessionSteps({ plan }: { plan: PlanView | null }) {
  if (plan === null) return null;
  const current = plan.etapes.findIndex((e) => e.courante);
  return (
    <section aria-label="Étapes de la séance" className="flex shrink-0 flex-col gap-2 rounded-3xl bg-surface px-3 py-2 shadow-sm">
      <ol className="flex items-start gap-1">
        {plan.etapes.map((e, i) => (
          <li
            key={e.id}
            aria-current={e.courante ? "step" : undefined}
            aria-label={`${e.titre}${e.faite ? ", faite, une étoile" : e.courante ? ", en cours" : ""}`}
            className={`flex flex-1 flex-col items-center rounded-xl px-1 py-1 text-center ${
              e.courante ? "bg-primary/15" : i < current && !e.faite ? "opacity-50" : ""
            }`}
          >
            <span aria-hidden="true" className="text-xl leading-none">
              {e.icone}
            </span>
            <span className={`text-[11px] leading-tight ${e.courante ? "font-semibold text-ink" : "text-ink-soft"}`}>{e.titre}</span>
            <span aria-hidden="true" className="h-4 text-xs leading-4">
              {e.faite ? "⭐" : ""}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex items-center justify-between gap-3 px-1">
        <span className="font-semibold">
          ⭐ {plan.etoiles} {plan.etoiles > 1 ? "étoiles" : "étoile"}
        </span>
        <ol aria-label="Jours pratiqués cette semaine" className="flex gap-1">
          {plan.semaine.map((d) => (
            <li
              key={d.date}
              aria-label={`${d.jour}${d.pratique ? " : pratiqué" : ""}${d.aujourdhui ? " (aujourd'hui)" : ""}`}
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs ${d.pratique ? "bg-reward/30" : "bg-bg text-ink-soft"} ${
                d.aujourdhui ? "ring-2 ring-primary" : ""
              }`}
            >
              {d.pratique ? "⭐" : d.jour}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * Boutons du prof : la question, puis de gros boutons avec une image (une grille pour les thèmes
 * de l'année). L'enfant touche sa réponse ou la dit au micro ; le bouton touché reste en couleur
 * le temps que le prof réponde.
 */
export function ChoiceCard({
  choice,
  busy,
  onPick,
}: {
  choice: BoardChoiceView;
  busy: boolean;
  onPick: (choiceId: string, option: BoardChoiceView["options"][number]) => void;
}) {
  const answered = choice.touched !== null;
  return (
    <section aria-label="Choix" className="flex shrink-0 flex-col gap-4">
      <p className="text-2xl font-semibold leading-snug">{choice.question}</p>
      <div
        role="group"
        aria-label={choice.question}
        className={choice.grille ? "grid grid-cols-2 gap-3 xl:grid-cols-3" : "flex flex-wrap gap-3"}
      >
        {choice.options.map((o) => {
          const picked = choice.touched === o.id;
          return (
            <button
              key={o.id}
              type="button"
              disabled={busy || answered}
              aria-pressed={picked}
              onClick={() => onPick(choice.id, o)}
              className={`flex min-h-20 items-center gap-3 rounded-2xl px-4 py-3 text-left text-lg font-semibold shadow-sm transition-transform active:scale-95 ${
                choice.grille ? "" : "min-w-48 flex-1"
              } ${picked ? "bg-primary text-white" : answered || busy ? "bg-bg opacity-40" : "bg-bg hover:bg-primary/10"}`}
            >
              {o.icone !== null && (
                <span aria-hidden="true" className="text-3xl leading-none">
                  {o.icone}
                </span>
              )}
              <span className="flex flex-col">
                <span>{o.libelle}</span>
                {o.detail !== null && <span className={`text-sm font-normal ${picked ? "text-white/90" : "text-ink-soft"}`}>{o.detail}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {!answered && <p className="text-ink-soft">Touche ta réponse, ou dis-la au micro.</p>}
    </section>
  );
}

/** Météo de l'humeur, à l'accueil : trois grosses images, un seul toucher. */
export function MoodPicker({ busy, onPick }: { busy: boolean; onPick: (humeur: Humeur) => void }) {
  return (
    <section aria-label="Météo de l'humeur" className="flex shrink-0 flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sm">
      <p className="text-ink-soft">Comment ça va aujourd&rsquo;hui ?</p>
      <div className="flex flex-wrap gap-3" role="group" aria-label="Choisis ta météo">
        {HUMEURS.map((h) => (
          <button
            key={h}
            type="button"
            disabled={busy}
            onClick={() => onPick(h)}
            className="flex h-24 min-w-28 flex-1 flex-col items-center justify-center gap-1 rounded-2xl bg-bg text-lg font-semibold shadow-sm active:scale-95 disabled:opacity-40"
          >
            <span aria-hidden="true" className="text-4xl">
              {HUMEUR_INFO[h].icone}
            </span>
            {HUMEUR_INFO[h].libelle}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Visuel du moment, dessiné par le code (un seul à la fois), étape par étape au rythme de la voix. */
export function VisualCard({ visual, calm }: { visual: BoardState["visual"]; calm: boolean }) {
  if (visual === null) return null;
  return (
    <figure
      aria-label="Tableau"
      className="flex max-h-[45%] shrink-0 flex-col items-center justify-center overflow-hidden rounded-3xl bg-surface p-4 shadow-sm"
    >
      <div className={`flex w-full max-w-lg justify-center [--visual-max-h:26vh] ${calm ? "[--visual-anim:0ms]" : ""}`}>
        <Visual spec={visual.spec} step={visual.step} />
      </div>
      <figcaption className="sr-only">{visual.description}</figcaption>
    </figure>
  );
}
