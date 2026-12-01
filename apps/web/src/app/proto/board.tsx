"use client";

import type { Manipulation, VisualSpec } from "@mon-prof/visuals";
import { Visual } from "@mon-prof/visuals/components";
import { Manipulate } from "@mon-prof/visuals/interactive";
import { useRef, useState } from "react";

/**
 * Tableau du prototype (phase 4, étapes 2 et 3) : l'exercice en cours avec un pavé numérique,
 * des boutons ou un clavier avec les accents (colonne de droite), le bouton 🔊 d'une dictée,
 * et le visuel du moment (sous l'avatar). Rétroaction immédiate et jamais punitive :
 * vert pour une réussite, orange chaud « Presque ! » pour une erreur, jamais de X rouge.
 * L'écran final viendra avec les enfants (docs/design-ui.md).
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
  statut: "attente" | "juste" | "faux";
  tentatives: number;
}

export interface BoardState {
  exercise: BoardExercise | null;
  /** Visuel du moment ; `step` : étapes montrées (null = tout). */
  visual: { spec: VisualSpec; description: string; etapes: number; step: number | null } | null;
}

export const EMPTY_BOARD: BoardState = { exercise: null, visual: null };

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
      <p role="status" className="rounded-full bg-success/15 px-4 py-1 text-lg font-semibold text-success-ink">
        ✓ Juste !
      </p>
    );
  }
  if (exercise.statut === "faux") {
    return (
      <p role="status" className="rounded-full bg-almost/15 px-4 py-1 text-lg font-semibold text-almost-ink">
        Presque ! Essaie encore.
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
}: {
  exercise: BoardExercise | null;
  busy: boolean;
  onAnswer: (exerciseId: string, value: string) => void;
  /** Dictée : fait entendre le mot. */
  onListen: (exerciseId: string) => void;
}) {
  if (exercise === null) return null;
  return (
    <section aria-label="Exercice" className="flex shrink-0 flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sm">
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
        <p className="text-3xl font-semibold leading-snug">{exercise.enonce}</p>
      )}
      {exercise.statut !== "juste" &&
        (exercise.manipulation !== null ? (
          <Manipulate
            // Ranger : le mot revient sur son étiquette après une erreur ; ailleurs, l'enfant garde son travail.
            key={exercise.manipulation.kind === "ranger" ? `${exercise.id}-${exercise.tentatives}` : exercise.id}
            m={exercise.manipulation}
            disabled={busy}
            onSubmit={(value) => onAnswer(exercise.id, value)}
          />
        ) : exercise.saisie === "texte" ? (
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
        ))}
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
