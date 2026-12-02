"use client";

import { ChoiceCard, EMPTY_BOARD, ExerciseCard, MoodPicker, SessionSteps, VisualCard } from "@/components/board";
import {
  describeMic,
  ENGINE_LABEL,
  isHandsFreeMic,
  type ProtoProfile,
  seconds,
  type SpeechEngine,
  STATUS_LABEL,
  useTutorSession,
  VOICE_OPTIONS,
  writeMicProcessing,
} from "@/lib/tutor/use-tutor-session";
import { type SpokenSentence } from "@/lib/speech/types";
import { HUMEUR_INFO } from "@mon-prof/tutor/plan";

export type { ProtoProfile } from "@/lib/tutor/use-tutor-session";

function Subtitle({ sentence, wordIndex }: { sentence: SpokenSentence | null; wordIndex: number }) {
  if (sentence === null) {
    return <p className="text-ink-soft">…</p>;
  }
  const word = sentence.words[wordIndex];
  if (word === undefined || word.start < 0) {
    return <p>{sentence.text}</p>;
  }
  return (
    <p>
      {sentence.text.slice(0, word.start)}
      <mark className="rounded bg-reward/40 px-0.5 text-ink">{sentence.text.slice(word.start, word.end)}</mark>
      {sentence.text.slice(word.end)}
    </p>
  );
}

export function PrototypeClient({ profiles }: { profiles: ProtoProfile[] }) {
  const {
    canvasRef,
    conversationRef,
    playerRef,
    recorderRef,
    abortRef,
    messagesRef,
    timingRef,
    avatar,
    setAvatar,
    profileId,
    setProfileId,
    profile,
    tutorSessionRef,
    board,
    setBoard,
    planView,
    setPlanView,
    vrmState,
    status,
    messages,
    setMessages,
    streamingText,
    liveText,
    micInfo,
    setMicInfo,
    micProcessing,
    setMicProcessing,
    draft,
    setDraft,
    pendingImage,
    setPendingImage,
    subtitle,
    setSubtitle,
    metrics,
    setMetrics,
    notice,
    playDictation,
    snapshot,
    settingsOpen,
    setSettingsOpen,
    savedNotice,
    loadSettings,
    sendTurn,
    startSession,
    pressMic,
    releaseMic,
    onVrmFile,
    onImageFile,
    saveSettings,
    conversation,
    speech,
    effectiveModel,
    modelLevels,
    fastTier,
    listening,
    micLabel,
  } = useTutorSession({ profiles });

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg text-ink">
      <header className="relative flex shrink-0 flex-wrap items-center gap-3 border-b border-black/5 px-6 py-3">
        <h1 className="text-lg font-semibold">Mon Prof · prototype</h1>
        <span
          className="min-w-44 rounded-full bg-surface px-3 py-1 text-center text-sm text-ink-soft shadow-sm"
          role="status"
          aria-live="polite"
        >
          {STATUS_LABEL[status]}
        </span>
        <label className="ml-auto flex items-center gap-2 text-sm">
          Profil
          <select
            className="rounded-full border border-black/10 bg-surface px-3 py-2"
            value={profileId ?? ""}
            onChange={(e) => {
              const next = profiles.find((p) => p.id === e.target.value) ?? null;
              playerRef.current?.stop();
              abortRef.current?.abort();
              tutorSessionRef.current = null;
              messagesRef.current = [];
              setMessages([]);
              setBoard(EMPTY_BOARD);
              setPlanView(null);
              setProfileId(next?.id ?? null);
              // L'avatar suit le profil : c'est le prof choisi avec l'enfant.
              if (next !== null) {
                setAvatar(next.tutorAvatar);
              }
            }}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.firstName} (prof : {p.tutorName})
              </option>
            ))}
            <option value="">Test de voix, sans profil</option>
          </select>
        </label>
        {profile !== null && (
          <button
            type="button"
            onClick={startSession}
            className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white"
          >
            {messages.length === 0 ? "Commencer la séance" : "Nouvelle séance"}
          </button>
        )}
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Avatar du prof">
          {(profile === null ? (["femme", "homme"] as const) : []).map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={avatar === a}
              onClick={() => setAvatar(a)}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                avatar === a ? "bg-primary text-white" : "bg-surface text-ink shadow-sm"
              }`}
            >
              {a === "femme" ? "Prof femme" : "Prof homme"}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-expanded={settingsOpen}
            aria-controls="reglages"
            className="rounded-full bg-surface px-4 py-2 text-sm font-medium shadow-sm"
          >
            Réglages
          </button>
        </div>

        {/* Les réglages s'ouvrent par-dessus la page : rien ne se déplace. */}
        {settingsOpen && snapshot !== null && conversation !== undefined && speech !== undefined && (
          <section
            id="reglages"
            aria-label="Réglages"
            className="absolute right-6 top-full z-20 mt-2 grid w-[min(56rem,calc(100vw-3rem))] gap-4 rounded-2xl bg-surface p-5 text-sm shadow-xl md:grid-cols-3"
          >
            <label className="flex flex-col gap-1">
              Modèle (conversation)
              <select
                className="rounded-lg border border-black/10 px-2 py-2"
                value={conversation.model ?? ""}
                onChange={(e) =>
                  void saveSettings({
                    conversation: {
                      ...conversation,
                      model: e.target.value === "" ? null : e.target.value,
                    },
                  })
                }
              >
                <option value="">Défaut ({snapshot.defaultModelDisplayName})</option>
                {snapshot.models.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Effort de raisonnement
              <select
                className="rounded-lg border border-black/10 px-2 py-2"
                value={conversation.effort}
                onChange={(e) =>
                  void saveSettings({ conversation: { ...conversation, effort: e.target.value } })
                }
              >
                {(modelLevels.length > 0 ? modelLevels : [conversation.effort]).map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2" title={fastTier?.description ?? ""}>
              <input
                type="checkbox"
                checked={conversation.fast && fastTier !== null}
                disabled={fastTier === null}
                onChange={(e) => void saveSettings({ conversation: { ...conversation, fast: e.target.checked } })}
              />
              Mode rapide (Fast)
              <span className="text-ink-soft">
                {fastTier !== null ? fastTier.description : "non offert par ce modèle"}
              </span>
            </label>
            <label className="flex flex-col gap-1">
              Débit de la voix : {snapshot.settings.voice.ratePercent} %
              <input
                type="range"
                min={-30}
                max={10}
                step={1}
                defaultValue={snapshot.settings.voice.ratePercent}
                onPointerUp={(e) =>
                  void saveSettings({
                    voice: { ...snapshot.settings.voice, ratePercent: Number(e.currentTarget.value) },
                  })
                }
              />
            </label>
            {(["femme", "homme"] as const).map((a) => (
              <label key={a} className="flex flex-col gap-1">
                Voix {a === "femme" ? "femme" : "homme"}
                <select
                  className="rounded-lg border border-black/10 px-2 py-2"
                  value={snapshot.settings.voice[a]}
                  onChange={(e) =>
                    void saveSettings({ voice: { ...snapshot.settings.voice, [a]: e.target.value } })
                  }
                >
                  {VOICE_OPTIONS[a].map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div />
            <label className="flex flex-col gap-1">
              Reconnaissance vocale
              <select
                className="rounded-lg border border-black/10 px-2 py-2"
                value={speech.engine}
                onChange={(e) =>
                  void saveSettings({ speech: { ...speech, engine: e.target.value as SpeechEngine } })
                }
              >
                <option value="whisper">Whisper (VPS)</option>
                <option value="azure">Azure fr-CA</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Modèle Whisper
              <select
                className="rounded-lg border border-black/10 px-2 py-2"
                value={speech.whisperModel ?? ""}
                disabled={!snapshot.speechService.online}
                onChange={(e) =>
                  void saveSettings({
                    speech: { ...speech, whisperModel: e.target.value === "" ? null : e.target.value },
                  })
                }
              >
                <option value="">
                  Défaut du service ({snapshot.speechService.defaultModel ?? "service arrêté"})
                </option>
                {snapshot.speechService.allowedModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                    {snapshot.speechService.loadedModels.includes(m) ? "" : " (chargé au premier usage)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2">
              <input
                type="checkbox"
                checked={speech.compare}
                onChange={(e) => void saveSettings({ speech: { ...speech, compare: e.target.checked } })}
              />
              Comparer Whisper et Azure
            </label>
            <label className="flex items-center gap-2 md:col-span-3">
              <input
                type="checkbox"
                checked={micProcessing}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setMicProcessing(enabled);
                  writeMicProcessing(enabled);
                  recorderRef.current?.setProcessing(enabled);
                  setMicInfo(null);
                }}
              />
              Filtre de bruit et gain automatique du navigateur
              <span className="text-ink-soft">
                désactivés par défaut : ils nuisent souvent à la reconnaissance (essai ici, sur ce navigateur)
              </span>
            </label>
            <div className="flex items-center gap-3 md:col-span-3">
              <button type="button" className="underline" onClick={() => void loadSettings(true)}>
                Actualiser
              </button>
              {savedNotice && <span className="text-success">Enregistré</span>}
              <button
                type="button"
                className="ml-auto rounded-full bg-bg px-4 py-2 font-medium"
                onClick={() => setSettingsOpen(false)}
              >
                Fermer
              </button>
            </div>
          </section>
        )}
      </header>

      <main className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-[2fr_3fr] lg:overflow-hidden">
        <section className="flex min-h-[420px] flex-col gap-3 lg:min-h-0" aria-label="Avatar du prof">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl bg-gradient-to-b from-[#E8EEF7] to-[#F7F5F0]">
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
            {(vrmState.error !== null || vrmState.loading) && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div className="max-w-xs rounded-2xl bg-surface/90 p-4 shadow">
                  <p className="mb-3">{vrmState.loading ? "Chargement de l'avatar…" : vrmState.error}</p>
                  {!vrmState.loading && (
                    <label className="inline-block cursor-pointer rounded-full bg-primary px-4 py-2 font-medium text-white">
                      Choisir un fichier VRM
                      <input type="file" accept=".vrm" className="sr-only" onChange={onVrmFile} />
                    </label>
                  )}
                </div>
              </div>
            )}
            {vrmState.error === null && !vrmState.loading && (
              <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 text-xs">
                {vrmState.missing.length > 0 ? (
                  <p className="rounded-lg bg-surface/90 px-2 py-1">
                    Expressions manquantes : {vrmState.missing.join(", ")}
                  </p>
                ) : (
                  <span />
                )}
                <label className="cursor-pointer rounded-lg bg-surface/80 px-2 py-1 text-ink-soft underline">
                  Changer le VRM
                  <input type="file" accept=".vrm" className="sr-only" onChange={onVrmFile} />
                </label>
              </div>
            )}
          </div>
          <VisualCard visual={board.visual} calm={profile?.calmMode ?? false} />
          <div className="h-28 shrink-0 overflow-hidden rounded-2xl bg-surface p-4 text-xl leading-relaxed shadow-sm">
            <Subtitle sentence={subtitle.sentence} wordIndex={subtitle.wordIndex} />
          </div>
        </section>

        <section className="flex min-h-[420px] flex-col gap-4 lg:min-h-0" aria-label="Conversation">
          <SessionSteps plan={profile !== null ? planView : null} />
          {profile !== null && board.choice != null && (
            <section className="rounded-3xl bg-surface p-4 shadow-sm">
              <ChoiceCard
                choice={board.choice}
                busy={status === "thinking" || status === "transcribing"}
                onPick={(choiceId, option) => {
                  playerRef.current?.unlock();
                  playerRef.current?.stop();
                  timingRef.current.releaseAt = performance.now();
                  setMetrics({});
                  void sendTurn(`${option.icone !== null ? `${option.icone} ` : ""}${option.libelle}`, null, { choix: { id: choiceId, option: option.id } });
                }}
              />
            </section>
          )}
          {profile !== null && planView !== null && planView.humeur === null && planView.etapes[0]?.courante === true && board.choice == null && (
            <MoodPicker
              busy={status === "thinking" || status === "transcribing"}
              onPick={(humeur) => {
                playerRef.current?.unlock();
                playerRef.current?.stop();
                timingRef.current.releaseAt = performance.now();
                setMetrics({});
                void sendTurn(`Ma météo : ${HUMEUR_INFO[humeur].icone} ${HUMEUR_INFO[humeur].libelle}`, null, { humeur });
              }}
            />
          )}
          <ExerciseCard
            exercise={board.exercise}
            busy={status === "thinking" || status === "transcribing"}
            onAnswer={(exerciseId, value) => {
              playerRef.current?.unlock();
              playerRef.current?.stop();
              timingRef.current.releaseAt = performance.now();
              setMetrics({});
              void sendTurn(value, null, { answer: { exerciseId, value } });
            }}
            onListen={(exerciseId) => void playDictation(exerciseId)}
          />
          <div className="relative flex min-h-32 flex-1 flex-col rounded-3xl bg-surface shadow-sm">
            <div ref={conversationRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
              {messages.length === 0 && streamingText === "" && liveText === "" && (
                <p className="text-ink-soft">
                  {profile !== null
                    ? `Clique sur « Commencer la séance » : ${profile.tutorName} accueille ${profile.firstName}. Ou parle-lui directement.`
                    : "Test de voix : clique sur « Parle au prof » (ou maintiens-le, ou la barre d'espace), ou écris un message."}
                </p>
              )}
              {messages.map((m, i) =>
                m.role === "note" ? (
                  <p key={i} className="self-center text-xs text-ink-soft">
                    {m.text}
                  </p>
                ) : (
                <div
                  key={i}
                  className={`max-w-[85%] rounded-2xl px-4 py-2 ${
                    m.role === "user" ? "self-end bg-primary/10" : "self-start bg-bg"
                  }`}
                >
                  {m.image !== undefined && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.image} alt="Photo envoyée" className="mb-2 max-h-40 rounded-lg" />
                  )}
                  {m.text}
                </div>
                ),
              )}
              {liveText !== "" && (
                <div className="max-w-[85%] self-end rounded-2xl bg-primary/5 px-4 py-2 text-ink-soft">
                  {liveText}
                </div>
              )}
              {streamingText !== "" && (
                <div className="max-w-[85%] self-start rounded-2xl bg-bg px-4 py-2 text-ink-soft">
                  {streamingText}
                </div>
              )}
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                className="absolute right-4 top-3 rounded-full bg-surface/90 px-3 py-1 text-xs text-ink-soft underline"
                onClick={() => {
                  playerRef.current?.stop();
                  tutorSessionRef.current = null;
                  setBoard(EMPTY_BOARD);
                  setPlanView(null);
                  messagesRef.current = [];
                  setMessages([]);
                  setSubtitle({ sentence: null, wordIndex: -1 });
                }}
              >
                Effacer
              </button>
            )}
          </div>

          <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-1 rounded-2xl bg-surface p-4 text-sm shadow-sm md:grid-cols-4">
            {(metrics.recognition ?? []).map((r) => (
              <div key={r.engine} className="col-span-2">
                <dt className="text-ink-soft">
                  {ENGINE_LABEL[r.engine]} · {seconds(r.ms)}
                  {metrics.recognition !== undefined &&
                    metrics.recognition.length > 1 &&
                    metrics.usedEngine === r.engine &&
                    " · utilisé"}
                </dt>
                <dd className="truncate" title={r.ok ? r.text : r.detail}>
                  {r.ok ? `« ${r.text} »` : r.detail}
                </dd>
              </div>
            ))}
            {metrics.recognition === undefined && (
              <div className="col-span-2">
                <dt className="text-ink-soft">Reconnaissance vocale</dt>
                <dd>—</dd>
              </div>
            )}
            <div>
              <dt className="text-ink-soft">Premier mot</dt>
              <dd>{seconds(metrics.server?.firstTokenMs)}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Délai ressenti</dt>
              <dd className="font-semibold">{seconds(metrics.perceivedMs)}</dd>
            </div>
            {micInfo !== null && (
              <div className="col-span-2 md:col-span-4">
                <dt className="sr-only">Micro</dt>
                <dd className="truncate text-ink-soft" title={describeMic(micInfo)}>
                  {isHandsFreeMic(micInfo) && (
                    <span className="mr-1 font-medium text-ink">
                      Micro Bluetooth « mains libres » (qualité téléphone) : préfère le micro du portable.
                    </span>
                  )}
                  {describeMic(micInfo)}
                </dd>
              </div>
            )}
            <div className="col-span-2 md:col-span-4">
              <dt className="sr-only">Modèle, effort et voix</dt>
              <dd className="truncate text-ink-soft">
                {metrics.server
                  ? `${metrics.server.model} · ${metrics.server.effort}${metrics.server.serviceTier !== null ? " · Fast" : ""} · ${metrics.server.voice} · première phrase prête en ${seconds(metrics.server.firstAudioMs)}`
                  : (effectiveModel ?? "—")}
              </dd>
            </div>
          </dl>
        </section>
      </main>

      {/* Barre du bas fixe : la zone de message a une hauteur réservée, rien ne bouge. */}
      <footer className="shrink-0 border-t border-black/5 bg-surface px-6 pb-4 pt-2">
        <p className="mb-2 h-6 truncate text-sm" role="alert" title={notice ?? undefined}>
          {notice !== null && (
            <>
              <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rounded-full bg-almost" />
              {notice}
            </>
          )}
        </p>
        <form
          className="flex items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            playerRef.current?.unlock();
            playerRef.current?.stop();
            timingRef.current.releaseAt = performance.now();
            setMetrics({});
            void sendTurn(draft, pendingImage);
          }}
        >
          <button
            type="button"
            aria-pressed={listening}
            aria-disabled={status === "transcribing"}
            onPointerDown={(e) => {
              if (e.button !== 0) {
                return;
              }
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
            className={`flex h-16 w-64 shrink-0 select-none flex-col items-center justify-center rounded-full text-white transition-colors ${
              listening ? "bg-success" : status === "transcribing" ? "bg-primary/60" : "bg-primary"
            }`}
          >
            <span className="text-lg font-semibold leading-tight">{micLabel.main}</span>
            <span className="text-xs leading-tight opacity-90">{micLabel.sub}</span>
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Écrire ma réponse"
            aria-label="Écrire ma réponse"
            className="h-16 min-w-0 flex-1 rounded-full border border-black/10 px-5 text-lg"
          />
          <button
            type="submit"
            disabled={draft.trim() === "" || status === "transcribing"}
            className="h-16 w-32 shrink-0 rounded-full bg-ink font-semibold text-white disabled:opacity-40"
          >
            Envoyer
          </button>
          <div className="flex h-16 w-32 shrink-0 items-center justify-center">
            {pendingImage === null ? (
              <label className="flex h-16 w-full cursor-pointer items-center justify-center rounded-full bg-bg font-medium">
                Photo
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onImageFile(e)} />
              </label>
            ) : (
              <button
                type="button"
                className="relative h-16 w-full overflow-hidden rounded-2xl"
                onClick={() => setPendingImage(null)}
                aria-label="Retirer la photo"
                title="Retirer la photo"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pendingImage} alt="" className="h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-black/50 text-xs text-white">Retirer</span>
              </button>
            )}
          </div>
        </form>
      </footer>
    </div>
  );
}
