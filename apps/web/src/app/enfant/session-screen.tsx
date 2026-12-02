"use client";

import { HUMEUR_INFO } from "@mon-prof/tutor/plan";
import { Visual } from "@mon-prof/visuals/components";
import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from "react";
import { leaveProfileAction } from "@/app/actions/profiles";
import { ChoiceCard, ExerciseCard, MoodPicker } from "@/components/board";
import { KeyboardIcon, MicIcon, PauseIcon, PlayIcon, SendIcon, StarIcon } from "@/components/icons";
import { PuppetProf } from "@/components/puppet-prof";
import { SPRITES } from "@/lib/avatar/puppet/sprites";
import type { SpokenSentence } from "@/lib/speech/types";
import { type ProtoProfile, useTutorSession } from "@/lib/tutor/use-tutor-session";

/**
 * Écran de séance de l'enfant (phase 4, étape 7), d'après la maquette « Lumière douce » choisie
 * avec l'enfant (docs/design-ui.md) : les étapes en haut avec le bouton Pause, le prof à gauche
 * avec les sous-titres, le tableau à droite (un élément actif à la fois), le gros bouton micro en
 * bas. Toute la logique de séance vient de `useTutorSession`, partagée avec /proto.
 */

/** Sous-titre : le mot dit est surligné au fil de la voix (aide aussi à la lecture). */
function SubtitleLine({ sentence, wordIndex }: { sentence: SpokenSentence | null; wordIndex: number }) {
  if (sentence === null) return <p className="text-ink-soft">…</p>;
  const word = sentence.words[wordIndex];
  if (word === undefined || word.start < 0) return <p>{sentence.text}</p>;
  return (
    <p>
      {sentence.text.slice(0, word.start)}
      <mark className="rounded-md bg-hl px-0.5 text-ink">{sentence.text.slice(word.start, word.end)}</mark>
      {sentence.text.slice(word.end)}
    </p>
  );
}

/** Gerbe d'étoiles d'une réussite (1,5 s au plus). Jamais en mode calme ni avec le mouvement réduit. */
function StarBurst() {
  const stars = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * 2 * Math.PI;
    const distance = 120 + (i % 3) * 40;
    return { dx: `${Math.round(Math.cos(angle) * distance)}px`, dy: `${Math.round(Math.sin(angle) * distance)}px` };
  });
  return (
    <div className="mp-burst" aria-hidden="true">
      {stars.map((s, i) => (
        // Contour blanc : l'étoile reste visible sur une part coloriée.
        <StarIcon key={i} className="text-reward" stroke="#fff" style={{ "--dx": s.dx, "--dy": s.dy } as CSSProperties} />
      ))}
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function SessionScreen({ profile }: { profile: ProtoProfile }) {
  const {
    puppetRef,
    character,
    setPuppetPaused,
    playerRef,
    abortRef,
    timingRef,
    board,
    planView,
    ended,
    status,
    liveText,
    subtitle,
    notice,
    setMetrics,
    playDictation,
    sendTurn,
    startSession,
    pressMic,
    releaseMic,
    listening,
    micLabel,
  } = useTutorSession({ profiles: [profile] });

  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [burst, setBurst] = useState(0);
  const lastStatus = useRef<string | null>(null);
  const busy = status === "thinking" || status === "transcribing";
  const calm = profile.calmMode;

  // Une réussite (« Juste ! ») fait jaillir des étoiles, une seule fois par exercice.
  useEffect(() => {
    const key = board.exercise === null ? null : `${board.exercise.id}:${board.exercise.statut}`;
    if (key === lastStatus.current) return;
    lastStatus.current = key;
    if (board.exercise?.statut !== "juste" || calm || prefersReducedMotion()) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBurst((n) => n + 1);
    const timer = setTimeout(() => setBurst(0), 1500);
    return () => clearTimeout(timer);
  }, [board.exercise, calm]);

  const answer = (exerciseId: string, value: string) => {
    playerRef.current?.unlock();
    playerRef.current?.stop();
    timingRef.current.releaseAt = performance.now();
    setMetrics({});
    void sendTurn(value, null, { answer: { exerciseId, value } });
  };

  /** Bouton du prof touché : son libellé part comme réponse, avec ce qu'il veut dire pour le code. */
  const pick = (choiceId: string, option: { id: string; libelle: string; icone: string | null }) => {
    playerRef.current?.unlock();
    playerRef.current?.stop();
    timingRef.current.releaseAt = performance.now();
    setMetrics({});
    void sendTurn(`${option.icone !== null ? `${option.icone} ` : ""}${option.libelle}`, null, { choix: { id: choiceId, option: option.id } });
  };

  const begin = () => {
    setStarted(true);
    startSession();
  };

  const pause = () => {
    // La voix se tait et le tour en cours s'arrête ; rien n'est perdu, on reprend quand il veut.
    playerRef.current?.stop();
    abortRef.current?.abort();
    setPaused(true);
    setPuppetPaused(true);
  };

  const sendWritten = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text === "" || busy) return;
    playerRef.current?.unlock();
    playerRef.current?.stop();
    timingRef.current.releaseAt = performance.now();
    setMetrics({});
    setDraft("");
    setWriting(false);
    void sendTurn(text, null, { via: "ecrit" });
  };

  const steps = planView?.etapes ?? [];
  const current = steps.findIndex((s) => s.courante);
  const stars = planView?.etoiles ?? 0;
  const choice = board.choice ?? null;
  // La météo, puis les boutons du prof : un seul élément actif à la fois.
  const showMood = started && !ended && planView !== null && planView.humeur === null && steps[0]?.courante === true && choice === null;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg text-ink">
      {/* Barre du haut : les étapes (pas de minutes), les étoiles, la pause toujours visible. */}
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3">
        <ol aria-label="Étapes de la séance" className="flex items-center gap-2">
          {(steps.length > 0 ? steps : Array.from({ length: 7 }, () => null)).map((s, i) => (
            <li
              key={i}
              aria-label={s === null ? undefined : `${s.titre}${s.faite ? ", faite" : s.courante ? ", en cours" : ""}`}
              aria-current={s?.courante === true ? "step" : undefined}
              className={
                s?.courante === true
                  ? "h-5 w-5 rounded-full bg-surface shadow-[inset_0_0_0_4px_var(--primary)]"
                  : s?.faite === true
                    ? "h-3.5 w-3.5 rounded-full bg-primary"
                    : "h-3.5 w-3.5 rounded-full bg-line"
              }
            />
          ))}
        </ol>
        <p className="text-lg font-semibold">
          {current >= 0 ? `Étape ${current + 1} sur ${steps.length} : ${steps[current]?.titre ?? ""}` : `Salut ${profile.firstName} !`}
        </p>
        <p className="ml-auto flex items-center gap-1.5 text-lg font-semibold" aria-label={`${stars} ${stars > 1 ? "étoiles" : "étoile"}`}>
          <StarIcon className="text-reward" width={26} height={26} />
          {stars}
        </p>
        <button
          type="button"
          onClick={pause}
          disabled={!started || paused || ended}
          className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-line bg-surface px-4 font-semibold disabled:opacity-40"
        >
          <PauseIcon width={20} height={20} /> Pause
        </button>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 px-5 lg:grid-cols-[minmax(0,38%)_minmax(0,1fr)]">
        {/* Le prof illustré et les sous-titres, sur le papier de son portrait. */}
        <section
          aria-label={`Ton prof, ${profile.tutorName}`}
          className="relative flex min-h-[280px] flex-col overflow-hidden rounded-3xl"
          style={{ background: SPRITES[character].background }}
        >
          <PuppetProf character={character} rootRef={puppetRef} className="min-h-0 w-full flex-1" />
          <div aria-live="polite" className="m-3 min-h-[4.5rem] rounded-2xl bg-surface px-4 py-3 text-xl leading-relaxed shadow-sm">
            <SubtitleLine sentence={subtitle.sentence} wordIndex={subtitle.wordIndex} />
          </div>
        </section>

        {/* Le tableau : un élément actif à la fois. */}
        <section
          aria-label="Tableau"
          className="relative min-h-0 overflow-hidden rounded-3xl bg-surface shadow-[0_1px_2px_rgba(31,41,51,0.06),0_10px_30px_rgba(31,41,51,0.07)]"
        >
          <div className="flex h-full flex-col gap-5 overflow-y-auto p-6">
            {!started ? (
              <div className="m-auto flex max-w-md flex-col items-center gap-5 text-center">
                <p className="text-3xl font-semibold">Salut {profile.firstName} !</p>
                <p className="text-xl text-ink-soft">{profile.tutorName} t&apos;attend pour la séance.</p>
                <button
                  type="button"
                  onClick={begin}
                  className="flex min-h-16 items-center gap-3 rounded-2xl bg-primary px-8 text-xl font-semibold text-white shadow-sm active:scale-95"
                >
                  <PlayIcon width={22} height={22} /> On commence !
                </button>
              </div>
            ) : ended ? (
              <div className="m-auto flex max-w-md flex-col items-center gap-4 text-center">
                <StarIcon className="text-reward" width={56} height={56} />
                <p className="text-3xl font-semibold">Bravo pour ta séance !</p>
                <p className="text-xl">
                  Tu as gagné {stars} {stars > 1 ? "étoiles" : "étoile"}.
                </p>
                {planView !== null && (
                  <ol aria-label="Jours pratiqués cette semaine" className="flex gap-1.5">
                    {planView.semaine.map((d) => (
                      <li
                        key={d.date}
                        aria-label={`${d.jour}${d.pratique ? " : pratiqué" : ""}`}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm ${d.pratique ? "bg-reward/30" : "bg-bg text-ink-soft"} ${
                          d.aujourdhui ? "ring-2 ring-primary" : ""
                        }`}
                      >
                        {d.pratique ? "⭐" : d.jour}
                      </li>
                    ))}
                  </ol>
                )}
                <form action={leaveProfileAction}>
                  <button type="submit" className="mt-2 min-h-12 rounded-2xl border-2 border-line px-6 font-semibold">
                    J&apos;ai fini pour aujourd&apos;hui
                  </button>
                </form>
              </div>
            ) : (
              <>
                {showMood && (
                  <MoodPicker
                    busy={busy}
                    onPick={(humeur) => {
                      playerRef.current?.unlock();
                      playerRef.current?.stop();
                      timingRef.current.releaseAt = performance.now();
                      setMetrics({});
                      void sendTurn(`Ma météo : ${HUMEUR_INFO[humeur].icone} ${HUMEUR_INFO[humeur].libelle}`, null, { humeur });
                    }}
                  />
                )}
                {choice !== null && <ChoiceCard choice={choice} busy={busy} onPick={pick} />}
                {board.visual !== null && (
                  <figure className={`flex w-full justify-center [--visual-max-h:34vh] ${calm ? "[--visual-anim:0ms]" : ""}`}>
                    <div className="w-full max-w-xl">
                      <Visual spec={board.visual.spec} step={board.visual.step} />
                    </div>
                    <figcaption className="sr-only">{board.visual.description}</figcaption>
                  </figure>
                )}
                {board.exercise !== null && (
                  <ExerciseCard exercise={board.exercise} busy={busy} plain onAnswer={answer} onListen={(id) => void playDictation(id)} />
                )}
                {!showMood && choice === null && board.visual === null && board.exercise === null && (
                  <p className="m-auto text-xl text-ink-soft">{profile.tutorName} va écrire ici.</p>
                )}
              </>
            )}
          </div>
          {burst > 0 && <StarBurst key={burst} />}

          {/* Pause : un voile calme sur le tableau, un cercle qui respire, un seul bouton. */}
          {paused && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-8 rounded-3xl bg-bg" role="dialog" aria-modal="true" aria-label="Pause">
              <div className={`h-40 w-40 rounded-full bg-primary/20 ${calm ? "" : "mp-breathe"}`} aria-hidden="true" />
              <p className="text-2xl font-semibold">On respire un peu.</p>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setPaused(false);
                  setPuppetPaused(false);
                }}
                className="flex min-h-16 items-center gap-3 rounded-full bg-primary px-10 text-xl font-semibold text-white shadow-sm"
              >
                <PlayIcon width={22} height={22} /> Je continue
              </button>
              <form action={leaveProfileAction}>
                <button type="submit" className="text-ink-soft underline underline-offset-4">
                  Arrêter pour aujourd&apos;hui
                </button>
              </form>
            </div>
          )}
        </section>
      </main>

      {/* Barre du bas, fixe : les messages ont leur place, le bouton ne bouge jamais. */}
      <footer className="grid grid-cols-1 items-center gap-3 px-5 py-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <p aria-live="polite" className="flex min-h-[52px] items-center text-lg text-ink-soft md:justify-end md:text-right">
          {liveText !== "" ? liveText : (notice ?? "")}
        </p>
        <button
          type="button"
          disabled={!started || paused || ended}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            pressMic();
          }}
          onPointerUp={releaseMic}
          onPointerCancel={releaseMic}
          onClick={(e) => {
            // Clavier (Entrée) : même comportement qu'un clic court.
            if (e.detail === 0) {
              pressMic();
              releaseMic();
            }
          }}
          aria-pressed={listening}
          className={`flex min-h-[68px] w-[360px] max-w-full select-none items-center justify-center gap-3 justify-self-center rounded-full px-5 text-[19px] font-semibold transition-colors disabled:opacity-40 ${
            listening ? "bg-ink text-bg" : status === "transcribing" ? "bg-primary/60 text-white" : "bg-primary text-white"
          }`}
        >
          <MicIcon width={26} height={26} />
          <span>
            {listening ? micLabel.main : status === "transcribing" ? micLabel.main : "Appuie pour parler"}
            <span className="block text-sm font-normal opacity-90">{micLabel.sub}</span>
          </span>
        </button>
        <div className="flex min-w-0 justify-center md:justify-start">
          {writing ? (
            <form onSubmit={sendWritten} className="flex w-full max-w-md items-center gap-2">
              <label htmlFor="ecrire" className="sr-only">
                Ta réponse
              </label>
              <input
                id="ecrire"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, 500))}
                autoComplete="off"
                spellCheck={false}
                placeholder="Écris ici"
                className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-4 text-xl"
              />
              <button
                type="submit"
                disabled={draft.trim() === "" || busy}
                aria-label="Envoyer"
                className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white disabled:opacity-40"
              >
                <SendIcon />
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={!started || paused || ended}
              onClick={() => setWriting(true)}
              className="flex min-h-14 items-center gap-2 rounded-2xl border-2 border-line bg-surface px-5 text-lg font-semibold disabled:opacity-40"
            >
              <KeyboardIcon /> Écrire ma réponse
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
