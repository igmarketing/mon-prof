"use client";

import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { AvatarStage } from "@/lib/avatar/avatar-stage";
import { PushToTalkRecorder } from "@/lib/speech/recorder";
import { SpeechPlayer } from "@/lib/speech/speech-player";
import { runTurn } from "@/lib/speech/turn-client";
import type { SpokenSentence, TurnMetrics } from "@/lib/speech/types";

type Avatar = "femme" | "homme";
type Status = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

interface Message {
  role: "user" | "assistant";
  text: string;
  image?: string;
}

interface ModelOption {
  slug: string;
  displayName: string;
  reasoningLevels: string[];
}

interface SettingsSnapshot {
  settings: {
    tasks: { conversation: { model: string | null; effort: string } };
    voice: { femme: string; homme: string; ratePercent: number };
  };
  defaultModelDisplayName: string;
  resolvedConversationModel: string | null;
  models: ModelOption[];
}

interface Metrics {
  server?: TurnMetrics;
  whisperMs?: number;
  whisperModel?: string;
  audioSeconds?: number;
  perceivedMs?: number;
}

/** Expressions que le modèle VRoid doit contenir (docs/voix-avatar.md). */
const REQUIRED_EXPRESSIONS = ["aa", "ih", "ou", "ee", "oh", "blink", "happy", "relaxed", "surprised", "sad"];

/** Voix fr-CA du catalogue Azure (docs/voix-avatar.md). */
const VOICE_OPTIONS: Record<Avatar, { value: string; label: string }[]> = {
  femme: [
    { value: "fr-CA-SylvieNeural", label: "Sylvie" },
    { value: "fr-CA-Sylvie:DragonHDLatestNeural", label: "Sylvie HD" },
  ],
  homme: [
    { value: "fr-CA-ThierryNeural", label: "Thierry" },
    { value: "fr-CA-Thierry:DragonHDLatestNeural", label: "Thierry HD" },
    { value: "fr-CA-AntoineNeural", label: "Antoine" },
    { value: "fr-CA-JeanNeural", label: "Jean" },
  ],
};

const STATUS_LABEL: Record<Status, string> = {
  idle: "Prêt",
  listening: "J'écoute…",
  transcribing: "Je lis ce que tu as dit…",
  thinking: "Le prof réfléchit…",
  speaking: "Le prof parle",
};

function seconds(ms: number | null | undefined): string {
  return ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(2).replace(".", ",")} s`;
}

async function imageToDataUrl(file: File, maxSide = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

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

export function PrototypeClient() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<AvatarStage | null>(null);
  const playerRef = useRef<SpeechPlayer | null>(null);
  const recorderRef = useRef<PushToTalkRecorder | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startingRef = useRef<Promise<void> | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const timingRef = useRef<{ releaseAt: number | null; firstAudioDone: boolean }>({
    releaseAt: null,
    firstAudioDone: false,
  });

  const [avatar, setAvatar] = useState<Avatar>("femme");
  const [vrmUrls, setVrmUrls] = useState<Record<Avatar, string | null>>({ femme: null, homme: null });
  const [vrmState, setVrmState] = useState<{ loading: boolean; error: string | null; missing: string[] }>({
    loading: false,
    error: null,
    missing: [],
  });
  const [status, setStatus] = useState<Status>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [draft, setDraft] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<{ sentence: SpokenSentence | null; wordIndex: number }>({
    sentence: null,
    wordIndex: -1,
  });
  const [metrics, setMetrics] = useState<Metrics>({});
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Scène 3D, lecteur audio et micro : créés une seule fois.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stage = new AvatarStage(canvas, { reducedMotion });
    const player = new SpeechPlayer({
      onSentenceStart: () => {
        setStatus("speaking");
        const timing = timingRef.current;
        if (!timing.firstAudioDone && timing.releaseAt !== null) {
          timing.firstAudioDone = true;
          const perceivedMs = performance.now() - timing.releaseAt;
          setMetrics((m) => ({ ...m, perceivedMs }));
        }
      },
      onIdle: () => setStatus((s) => (s === "speaking" ? "idle" : s)),
    });
    stage.setMouthSource(() => player.mouth());
    const recorder = new PushToTalkRecorder();
    stageRef.current = stage;
    playerRef.current = player;
    recorderRef.current = recorder;

    // Sous-titres : on suit le mot en cours à chaque image.
    let frame = 0;
    let lastSentence: SpokenSentence | null = null;
    let lastWord = -2;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const sentence = player.currentSentence();
      const word = player.currentWordIndex();
      if (sentence !== null && (sentence !== lastSentence || word !== lastWord)) {
        lastSentence = sentence;
        lastWord = word;
        setSubtitle({ sentence, wordIndex: word });
      }
    };
    follow();

    return () => {
      cancelAnimationFrame(frame);
      player.stop();
      recorder.dispose();
      stage.dispose();
    };
  }, []);

  useEffect(() => {
    stageRef.current?.setThinking(status === "thinking" || status === "transcribing");
  }, [status]);

  // Chargement du modèle VRM : fichier choisi, sinon /avatars/<avatar>.vrm.
  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      const chosen = vrmUrls[avatar];
      const url = chosen ?? `/avatars/${avatar}.vrm`;
      setVrmState({ loading: true, error: null, missing: [] });
      if (chosen === null) {
        const head = await fetch(url, { method: "HEAD" }).catch(() => null);
        if (head === null || !head.ok) {
          if (!cancelled) {
            setVrmState({
              loading: false,
              error: `Aucun modèle VRM pour « ${avatar} ». Choisis un fichier .vrm exporté de VRoid Studio.`,
              missing: [],
            });
          }
          return;
        }
      }
      try {
        await stage.load(url);
        if (!cancelled) {
          const available = stage.availableExpressions();
          setVrmState({
            loading: false,
            error: null,
            missing: REQUIRED_EXPRESSIONS.filter((e) => !available.includes(e)),
          });
        }
      } catch (e) {
        if (!cancelled) {
          setVrmState({ loading: false, error: e instanceof Error ? e.message : String(e), missing: [] });
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [avatar, vrmUrls]);

  const loadSettings = useCallback(async (refresh = false) => {
    const response = await fetch(`/api/proto/settings${refresh ? "?refresh=1" : ""}`);
    const data = (await response.json()) as SettingsSnapshot | { message: string };
    if (!response.ok || !("settings" in data)) {
      setError("message" in data ? data.message : "Réglages indisponibles.");
      return;
    }
    setSnapshot(data);
  }, []);

  useEffect(() => {
    // Chargement initial des réglages depuis le serveur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSettings();
  }, [loadSettings]);

  const sendTurn = useCallback(
    async (text: string, image: string | null) => {
      const trimmed = text.trim();
      if (trimmed === "") {
        return;
      }
      const userMessage: Message = { role: "user", text: trimmed, image: image ?? undefined };
      const history = [...messagesRef.current, userMessage];
      messagesRef.current = history;
      setMessages(history);
      setDraft("");
      setPendingImage(null);
      setError(null);
      setStatus("thinking");
      setStreamingText("");
      timingRef.current.firstAudioDone = false;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let answer = "";
      try {
        await runTurn(
          {
            avatar,
            messages: history.map((m) => ({ role: m.role, text: m.text })),
            image: image ?? undefined,
          },
          (event) => {
            switch (event.type) {
              case "delta":
                answer += event.text;
                setStreamingText(answer);
                break;
              case "sentence":
                playerRef.current?.enqueue(event.sentence);
                break;
              case "done":
                setMetrics((m) => ({ ...m, server: event.metrics }));
                break;
              case "error":
                setError(event.message);
                break;
              case "status":
                break;
            }
          },
          controller.signal,
        );
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }
      if (answer.trim() !== "") {
        const withAnswer = [...messagesRef.current, { role: "assistant" as const, text: answer.trim() }];
        messagesRef.current = withAnswer;
        setMessages(withAnswer);
      }
      setStreamingText("");
      if (!(playerRef.current?.speaking ?? false)) {
        setStatus("idle");
      }
    },
    [avatar],
  );

  const stopListening = useCallback(async () => {
    const recorder = recorderRef.current;
    if (recorder === null) {
      return;
    }
    if (startingRef.current !== null) {
      await startingRef.current.catch(() => undefined);
    }
    const blob = await recorder.stop();
    if (blob === null) {
      setStatus((s) => (s === "listening" ? "idle" : s));
      return;
    }
    timingRef.current.releaseAt = performance.now();
    setStatus("transcribing");
    const form = new FormData();
    form.set("audio", blob, "parole.webm");
    try {
      const response = await fetch("/api/proto/transcribe", { method: "POST", body: form });
      const data = (await response.json()) as {
        text?: string;
        error?: string;
        whisperMs?: number;
        audioSeconds?: number;
        model?: string;
      };
      if (!response.ok || data.text === undefined) {
        setError(data.error ?? "Reconnaissance vocale impossible.");
        setStatus("idle");
        return;
      }
      setMetrics((m) => ({
        ...m,
        whisperMs: data.whisperMs,
        audioSeconds: data.audioSeconds,
        whisperModel: data.model,
      }));
      if (data.text.trim() === "") {
        setError("Je n'ai rien entendu. Essaie encore en parlant près du micro.");
        setStatus("idle");
        return;
      }
      await sendTurn(data.text, null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("idle");
    }
  }, [sendTurn]);

  const startListening = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder === null || recorder.recording || startingRef.current !== null) {
      return;
    }
    playerRef.current?.unlock();
    playerRef.current?.stop();
    abortRef.current?.abort();
    setError(null);
    const starting = recorder
      .start(30_000, () => void stopListening())
      .then(() => setStatus("listening"))
      .catch(() => {
        setError("Le micro n'est pas autorisé. Vérifie les permissions du navigateur.");
        setStatus("idle");
      })
      .finally(() => {
        startingRef.current = null;
      });
    startingRef.current = starting;
  }, [stopListening]);

  // Barre d'espace maintenue = parler (sauf pendant la saisie de texte).
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || isTypingTarget(event.target)) {
        return;
      }
      event.preventDefault();
      startListening();
    };
    const up = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isTypingTarget(event.target)) {
        return;
      }
      event.preventDefault();
      void stopListening();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [startListening, stopListening]);

  const onVrmFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    setVrmUrls((prev) => ({ ...prev, [avatar]: URL.createObjectURL(file) }));
    event.target.value = "";
  };

  const onImageFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file !== undefined) {
      setPendingImage(await imageToDataUrl(file));
    }
  };

  const saveSettings = async (update: Record<string, unknown>) => {
    const response = await fetch("/api/proto/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(update),
    });
    const data = (await response.json()) as SettingsSnapshot | { error?: string; message?: string };
    if (!response.ok || !("settings" in data)) {
      setError("error" in data ? (data.error ?? data.message ?? "Erreur") : "Erreur");
      return;
    }
    setSnapshot(data);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const conversation = snapshot?.settings.tasks.conversation;
  const effectiveModel = conversation?.model ?? snapshot?.resolvedConversationModel ?? null;
  const modelLevels = snapshot?.models.find((m) => m.slug === effectiveModel)?.reasoningLevels ?? [];
  const busy = status === "thinking" || status === "transcribing";

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <header className="flex flex-wrap items-center gap-3 border-b border-black/5 px-6 py-3">
        <h1 className="text-lg font-semibold">Mon Prof · prototype phase 1</h1>
        <span
          className="rounded-full bg-surface px-3 py-1 text-sm text-ink-soft shadow-sm"
          role="status"
          aria-live="polite"
        >
          {STATUS_LABEL[status]}
        </span>
        <div className="ml-auto flex items-center gap-2" role="radiogroup" aria-label="Avatar du prof">
          {(["femme", "homme"] as const).map((a) => (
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
            className="rounded-full bg-surface px-4 py-2 text-sm font-medium shadow-sm"
          >
            Réglages
          </button>
        </div>
      </header>

      {settingsOpen && snapshot !== null && conversation !== undefined && (
        <section className="grid gap-4 border-b border-black/5 bg-surface px-6 py-4 text-sm md:grid-cols-5" aria-label="Réglages">
          <label className="flex flex-col gap-1">
            Modèle (conversation)
            <select
              className="rounded-lg border border-black/10 px-2 py-2"
              value={conversation.model ?? ""}
              onChange={(e) =>
                void saveSettings({
                  conversation: { model: e.target.value === "" ? null : e.target.value, effort: conversation.effort },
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
                void saveSettings({ conversation: { model: conversation.model, effort: e.target.value } })
              }
            >
              {(modelLevels.length > 0 ? modelLevels : [conversation.effort]).map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          {(["femme", "homme"] as const).map((a) => (
            <label key={a} className="flex flex-col gap-1">
              Voix {a === "femme" ? "femme" : "homme"}
              <select
                className="rounded-lg border border-black/10 px-2 py-2"
                value={snapshot.settings.voice[a]}
                onChange={(e) => void saveSettings({ voice: { ...snapshot.settings.voice, [a]: e.target.value } })}
              >
                {VOICE_OPTIONS[a].map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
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
          <div className="flex items-center gap-3 md:col-span-5">
            <button type="button" className="underline" onClick={() => void loadSettings(true)}>
              Actualiser la liste des modèles
            </button>
            {savedNotice && <span className="text-success">Enregistré</span>}
          </div>
        </section>
      )}

      <main className="grid flex-1 gap-6 p-6 lg:grid-cols-[2fr_3fr]">
        <section className="flex flex-col gap-3" aria-label="Avatar du prof">
          <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-3xl bg-gradient-to-b from-[#E8EEF7] to-[#F7F5F0]">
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
          </div>
          {vrmState.missing.length > 0 && (
            <p className="rounded-xl bg-almost/15 px-3 py-2 text-sm">
              Expressions manquantes dans ce modèle : {vrmState.missing.join(", ")}
            </p>
          )}
          <div className="min-h-[5.5rem] rounded-2xl bg-surface p-4 text-xl leading-relaxed shadow-sm" aria-live="off">
            <Subtitle sentence={subtitle.sentence} wordIndex={subtitle.wordIndex} />
          </div>
          {vrmState.error === null && !vrmState.loading && (
            <label className="cursor-pointer self-start text-sm text-ink-soft underline">
              Changer le modèle VRM
              <input type="file" accept=".vrm" className="sr-only" onChange={onVrmFile} />
            </label>
          )}
        </section>

        <section className="flex min-h-0 flex-col gap-4" aria-label="Conversation">
          <div className="flex min-h-[260px] flex-1 flex-col gap-3 overflow-y-auto rounded-3xl bg-surface p-5 shadow-sm">
            {messages.length === 0 && streamingText === "" && (
              <p className="text-ink-soft">
                Maintiens le bouton micro (ou la barre d&apos;espace) et parle, ou écris un message.
              </p>
            )}
            {messages.map((m, i) => (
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
            ))}
            {streamingText !== "" && (
              <div className="max-w-[85%] self-start rounded-2xl bg-bg px-4 py-2 text-ink-soft">{streamingText}</div>
            )}
          </div>

          {error !== null && (
            <p className="rounded-xl bg-almost/15 px-4 py-2" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sm">
            {pendingImage !== null && (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pendingImage} alt="Photo à envoyer" className="h-16 rounded-lg" />
                <button type="button" className="text-sm underline" onClick={() => setPendingImage(null)}>
                  Retirer la photo
                </button>
              </div>
            )}
            <form
              className="flex flex-wrap items-center gap-3"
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
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setMetrics({});
                  startListening();
                }}
                onPointerUp={() => void stopListening()}
                onPointerCancel={() => void stopListening()}
                disabled={busy}
                className={`min-h-14 rounded-full px-6 text-lg font-semibold text-white ${
                  status === "listening" ? "bg-success" : "bg-primary"
                } disabled:opacity-50`}
              >
                {status === "listening" ? "Je t'écoute…" : "Maintiens pour parler"}
              </button>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Écrire ma réponse"
                aria-label="Écrire ma réponse"
                className="min-h-14 flex-1 rounded-full border border-black/10 px-5 text-lg"
              />
              <button
                type="submit"
                disabled={busy || draft.trim() === ""}
                className="min-h-14 rounded-full bg-ink px-6 font-semibold text-white disabled:opacity-40"
              >
                Envoyer
              </button>
              <label className="min-h-14 cursor-pointer content-center rounded-full bg-bg px-5 font-medium">
                Photo
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onImageFile(e)} />
              </label>
            </form>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-2xl bg-surface p-4 text-sm shadow-sm md:grid-cols-3">
            <div>
              <dt className="text-ink-soft">Reconnaissance (Whisper)</dt>
              <dd>
                {seconds(metrics.whisperMs)}
                {metrics.audioSeconds !== undefined &&
                  ` pour ${metrics.audioSeconds.toFixed(1).replace(".", ",")} s d'audio`}
              </dd>
            </div>
            <div>
              <dt className="text-ink-soft">Premier mot du modèle</dt>
              <dd>{seconds(metrics.server?.firstTokenMs)}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Première phrase prête (serveur)</dt>
              <dd>{seconds(metrics.server?.firstAudioMs)}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Délai ressenti (fin de parole → voix)</dt>
              <dd className="font-semibold">{seconds(metrics.perceivedMs)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-ink-soft">Modèle · effort · voix</dt>
              <dd>
                {metrics.server
                  ? `${metrics.server.model} · ${metrics.server.effort} · ${metrics.server.voice}`
                  : (effectiveModel ?? "—")}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className="self-start text-sm text-ink-soft underline"
            onClick={() => {
              playerRef.current?.stop();
              messagesRef.current = [];
              setMessages([]);
              setSubtitle({ sentence: null, wordIndex: -1 });
            }}
          >
            Effacer la conversation
          </button>
        </section>
      </main>
    </div>
  );
}
