"use client";

import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import type { AvatarCue, ToolEvent } from "@mon-prof/tutor";
import { AvatarStage, type EmotionExpression } from "@/lib/avatar/avatar-stage";
import { LiveAzureRecognizer, preloadLiveAzure } from "@/lib/speech/live-azure";
import { phrasesFromHint } from "@/lib/speech/phrases";
import { MIN_RECORDING_MS, onPress, onRelease, RELEASE_TAIL_MS } from "@/lib/speech/push-to-talk";
import { type MicInfo, PRE_ROLL_MAX_MS, PushToTalkRecorder } from "@/lib/speech/recorder";
import { SpeechPlayer } from "@/lib/speech/speech-player";
import { runTurn, runTutorTurn } from "@/lib/speech/turn-client";
import type { PlanView, SpokenSentence, TurnEvent, TurnMetrics } from "@/lib/speech/types";
import { encodeWav, SPEECH_SAMPLE_RATE } from "@/lib/speech/wav";
import { HUMEUR_INFO, type Humeur } from "@mon-prof/tutor/plan";
import { type BoardState, EMPTY_BOARD, ExerciseCard, MoodPicker, SessionSteps, VisualCard } from "./board";

type Avatar = "femme" | "homme";
type Status = "idle" | "listening" | "transcribing" | "thinking" | "speaking";
type SpeechEngine = "whisper" | "azure";
/** « hold » : bouton maintenu (relâcher envoie) ; « click » : deuxième clic pour envoyer. */
type MicMode = "hold" | "click";

interface Message {
  /** « note » : ce que le code a fait pendant le tour (outil), affiché pour le parent. */
  role: "user" | "assistant" | "note";
  text: string;
  image?: string;
}

/** Profil d'enfant offert dans le prototype (rien de sensible). */
export interface ProtoProfile {
  id: string;
  firstName: string;
  tutorName: string;
  tutorAvatar: Avatar;
  calmMode: boolean;
}

/** Émotions et gestes du prof → expressions VRM. Les gestes attendent leurs animations (VRMA). */
const CUE_EXPRESSION: Record<string, EmotionExpression | null> = {
  "emotion:joie": "happy",
  "emotion:calme": "relaxed",
  "emotion:surprise": "surprised",
  "emotion:tristesse": "sad",
  "geste:saluer": "happy",
  "geste:pouce": "happy",
  "geste:applaudir": "happy",
  "geste:tape_main": "happy",
  "geste:pointer": null,
  "geste:reflechir": null,
};

function expressionOf(cue: AvatarCue): EmotionExpression | null {
  if (cue.kind === "etape") return null;
  return CUE_EXPRESSION[`${cue.kind}:${cue.name}`] ?? null;
}

/** Délai avant une balise placée au milieu d'une phrase : début du mot qui la suit. */
function cueDelayMs(sentence: SpokenSentence, at: number): number {
  if (at <= 0) {
    return 0;
  }
  const word = sentence.words.find((w) => w.start >= at);
  return word === undefined ? 0 : word.t / sentence.playbackRate;
}

/** Ce que le parent voit d'un outil (jamais le contenu d'une alerte). */
function describeTool(name: string, event: ToolEvent): string {
  switch (event.kind) {
    case "recherche":
      return `Objectifs cherchés : ${event.resultats} trouvé(s)`;
    case "notion":
      return `Notion en cours : ${event.objectifs.map((o) => o.enonce).join(" ; ")}`;
    case "examen":
      return `Examen enregistré : ${event.matiere === "francais" ? "français" : "mathématique"}, ${event.date} (dans ${event.joursRestants} j)`;
    case "detour":
      return `Détour noté (${event.total} depuis le début)`;
    case "alerte":
      return "Alerte envoyée au parent (espace parent → Suivi)";
    case "pause_bouge":
      return "Pause bouge !";
    case "observation":
      return "Observation notée pour la mémoire";
    case "fin_seance":
      return "Séance terminée";
    case "etape":
      return `Étape de la séance : ${event.etape} (${event.etoiles} étoile${event.etoiles > 1 ? "s" : ""})`;
    case "exercice":
      return `Exercice (niveau ${event.niveau}) : ${event.enonce}`;
    case "visuel":
      return `Visuel : ${event.description}`;
    case "refus":
      return `${name} refusé par le code : ${event.erreur}`;
  }
}

interface ModelOption {
  slug: string;
  displayName: string;
  reasoningLevels: string[];
  fastTier: { id: string; description: string } | null;
}

interface SettingsSnapshot {
  settings: {
    tasks: { conversation: { model: string | null; effort: string; fast: boolean } };
    voice: { femme: string; homme: string; ratePercent: number };
    speech: { engine: SpeechEngine; compare: boolean; whisperModel: string | null };
  };
  speechService: {
    online: boolean;
    defaultModel: string | null;
    allowedModels: string[];
    loadedModels: string[];
  };
  defaultModelDisplayName: string;
  resolvedConversationModel: string | null;
  models: ModelOption[];
}

interface EngineResult {
  engine: SpeechEngine;
  ok: boolean;
  text: string;
  ms: number;
  detail: string;
}

interface Metrics {
  server?: TurnMetrics;
  audioSeconds?: number;
  recognition?: EngineResult[];
  usedEngine?: SpeechEngine;
  perceivedMs?: number;
}

interface TranscribeResponse {
  text?: string;
  error?: string;
  engine?: SpeechEngine;
  audioSeconds?: number;
  results?: EngineResult[];
}

type SpeechSettings = SettingsSnapshot["settings"]["speech"];

/** Préférence de ce navigateur : filtre de bruit et gain automatique (désactivés par défaut). */
const MIC_PROCESSING_KEY = "monprof.proto.micProcessing";

function readMicProcessing(): boolean {
  try {
    return window.localStorage.getItem(MIC_PROCESSING_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMicProcessing(enabled: boolean): void {
  try {
    window.localStorage.setItem(MIC_PROCESSING_KEY, enabled ? "1" : "0");
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour cette page seulement.
  }
}

/** Micro Bluetooth en mode « mains libres » : qualité téléphone, la reconnaissance en souffre. */
function isHandsFreeMic(info: MicInfo): boolean {
  return /hands-?free|mains[ -]libres/i.test(info.label) || (info.deviceSampleRate !== null && info.deviceSampleRate < 16_000);
}

function describeMic(info: MicInfo): string {
  const rate = info.deviceSampleRate !== null ? `${info.deviceSampleRate / 1000} kHz`.replace(".", ",") : "fréquence inconnue";
  const filters =
    info.noiseSuppression === true || info.autoGainControl === true ? "filtres du navigateur actifs" : "audio brut";
  return `${info.label || "Micro"} · ${rate} · ${filters}`;
}

/** Azure en direct : moteur Azure choisi, hors mode comparaison. */
function usesLiveAzure(speech: SpeechSettings | null): boolean {
  return speech !== null && speech.engine === "azure" && !speech.compare;
}

/** Transcription par envoi du WAV au serveur (Whisper, comparaison, ou relais). */
async function transcribeUpload(
  samples: Float32Array,
  hint: string,
  engine?: SpeechEngine,
): Promise<{ ok: boolean; data: TranscribeResponse }> {
  const form = new FormData();
  form.set("audio", new Blob([encodeWav(samples)], { type: "audio/wav" }), "parole.wav");
  if (hint !== "") {
    form.set("hint", hint);
  }
  if (engine !== undefined) {
    form.set("engine", engine);
  }
  const response = await fetch("/api/proto/transcribe", { method: "POST", body: form });
  const data = (await response.json()) as TranscribeResponse;
  return { ok: response.ok && data.text !== undefined, data };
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

const ENGINE_LABEL: Record<SpeechEngine, string> = {
  whisper: "Whisper",
  azure: "Azure fr-CA",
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

export function PrototypeClient({ profiles }: { profiles: ProtoProfile[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<AvatarStage | null>(null);
  const playerRef = useRef<SpeechPlayer | null>(null);
  const recorderRef = useRef<PushToTalkRecorder | null>(null);
  const liveRef = useRef<LiveAzureRecognizer | null>(null);
  const speechSettingsRef = useRef<SpeechSettings | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startingRef = useRef<Promise<void> | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const statusRef = useRef<Status>("idle");
  /** Vrai de la demande d'écoute jusqu'à la demande d'arrêt (évite les doubles départs). */
  const listeningRef = useRef(false);
  const pressRef = useRef<{ at: number; startedListening: boolean } | null>(null);
  const timingRef = useRef<{ releaseAt: number | null; firstAudioDone: boolean }>({
    releaseAt: null,
    firstAudioDone: false,
  });
  /** Moment où la voix du prof s'est tue (la pré-écoute ne doit pas la reprendre). */
  const profQuietSinceRef = useRef(Number.NEGATIVE_INFINITY);

  const [avatar, setAvatar] = useState<Avatar>(profiles[0]?.tutorAvatar ?? "femme");
  /** Profil choisi : null = test de voix de la phase 1 (sans prof ni séance). */
  const [profileId, setProfileId] = useState<string | null>(profiles[0]?.id ?? null);
  const profile = profiles.find((p) => p.id === profileId) ?? null;
  const tutorSessionRef = useRef<string | null>(null);
  /** Tableau : exercice en cours et visuel du moment (phase 4, étape 2). */
  const [board, setBoard] = useState<BoardState>(EMPTY_BOARD);
  /** Moment de la dernière vérification d'une réponse (mini-examen : la garder visible un instant). */
  const lastVerificationRef = useRef(Number.NEGATIVE_INFINITY);
  /** Plan de séance : étapes, étoiles, semaine, humeur (phase 4, étape 5). */
  const [planView, setPlanView] = useState<PlanView | null>(null);
  /**
   * Étapes du visuel au rythme de la voix (phase 4, étape 4). Le prof parle d'abord, puis montre
   * le visuel : une balise `<etape/>` peut donc sonner avant que le visuel arrive (on la garde
   * pour lui), ou après (le visuel avance). Un tour sans nouveau visuel fait avancer celui du
   * tableau. Le visuel reste à l'étape où le prof s'arrête : il ne montre jamais plus qu'il n'a dit.
   */
  const visualTurnRef = useRef({ arrived: true, pending: 0 });
  const moveVisual = useCallback((by: number) => {
    setBoard((b) =>
      b.visual !== null && b.visual.step !== null ? { ...b, visual: { ...b.visual, step: Math.min(b.visual.step + by, b.visual.etapes) } } : b,
    );
  }, []);
  const advanceVisual = useCallback(() => {
    const turn = visualTurnRef.current;
    if (turn.arrived) moveVisual(1);
    else turn.pending += 1;
  }, [moveVisual]);
  const [vrmUrls, setVrmUrls] = useState<Record<Avatar, string | null>>({ femme: null, homme: null });
  const [vrmState, setVrmState] = useState<{ loading: boolean; error: string | null; missing: string[] }>({
    loading: false,
    error: null,
    missing: [],
  });
  const [status, setStatusState] = useState<Status>("idle");
  const [micMode, setMicMode] = useState<MicMode>("hold");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState("");
  /** Ce que l'enfant dit, affiché pendant qu'il parle (Azure en direct). */
  const [liveText, setLiveText] = useState("");
  const [micInfo, setMicInfo] = useState<MicInfo | null>(null);
  // Le panneau des réglages n'est jamais rendu côté serveur : pas d'écart à l'hydratation.
  const [micProcessing, setMicProcessing] = useState(
    () => typeof window !== "undefined" && readMicProcessing(),
  );
  const [draft, setDraft] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<{ sentence: SpokenSentence | null; wordIndex: number }>({
    sentence: null,
    wordIndex: -1,
  });
  const [metrics, setMetrics] = useState<Metrics>({});
  const [notice, setNotice] = useState<string | null>(null);
  /** Dictée : le son du mot vient du serveur ; le mot n'arrive jamais au navigateur en texte. */
  const dictationAudioRef = useRef<HTMLAudioElement | null>(null);
  const playDictation = useCallback(async (exerciseId: string) => {
    const sessionId = tutorSessionRef.current;
    if (sessionId === null) return;
    playerRef.current?.stop();
    try {
      const response = await fetch(`/api/prof/dictee?${new URLSearchParams({ sessionId, exerciseId }).toString()}`);
      if (!response.ok) {
        setNotice("Je n'arrive pas à faire entendre le mot. Réessaie dans un instant.");
        return;
      }
      const rate = Number(response.headers.get("X-Playback-Rate") ?? "1");
      const url = URL.createObjectURL(await response.blob());
      dictationAudioRef.current?.pause();
      const audio = new Audio(url);
      audio.playbackRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      audio.onended = () => URL.revokeObjectURL(url);
      dictationAudioRef.current = audio;
      await audio.play();
    } catch {
      setNotice("Je n'arrive pas à faire entendre le mot. Réessaie dans un instant.");
    }
  }, []);
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const setStatus = useCallback((next: Status | ((s: Status) => Status)) => {
    setStatusState((current) => {
      const value = typeof next === "function" ? next(current) : next;
      statusRef.current = value;
      return value;
    });
  }, []);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // La conversation défile toute seule jusqu'au dernier message.
  useEffect(() => {
    const box = conversationRef.current;
    if (box !== null) {
      box.scrollTop = box.scrollHeight;
    }
  }, [messages, streamingText, liveText]);

  // Scène 3D, lecteur audio et micro : créés une seule fois.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stage = new AvatarStage(canvas, { reducedMotion });
    const player = new SpeechPlayer({
      onSentenceStart: (sentence) => {
        for (const placed of sentence.cues ?? []) {
          if (placed.cue.kind === "etape") {
            setTimeout(advanceVisual, cueDelayMs(sentence, placed.at));
            continue;
          }
          const expression = expressionOf(placed.cue);
          if (expression !== null) {
            setTimeout(() => stage.showEmotion(expression), cueDelayMs(sentence, placed.at));
          }
        }
        setStatus("speaking");
        const timing = timingRef.current;
        if (!timing.firstAudioDone && timing.releaseAt !== null) {
          timing.firstAudioDone = true;
          const perceivedMs = performance.now() - timing.releaseAt;
          setMetrics((m) => ({ ...m, perceivedMs }));
        }
      },
      onIdle: () => {
        profQuietSinceRef.current = performance.now();
        setStatus((s) => (s === "speaking" ? "idle" : s));
      },
    });
    stage.setMouthSource(() => player.mouth());
    const recorder = new PushToTalkRecorder({ processing: readMicProcessing() });
    // Permission déjà accordée : le micro s'ouvre tout de suite, le premier appui ne coupe rien.
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((permission) => {
        if (permission.state === "granted") {
          recorder.warmUp();
        }
      })
      .catch(() => undefined);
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

    const live = liveRef;
    return () => {
      cancelAnimationFrame(frame);
      player.stop();
      live.current?.abort();
      recorder.dispose();
      stage.dispose();
    };
  }, [setStatus, advanceVisual]);

  // Azure en direct : le SDK et un jeton sont préparés dès que les réglages arrivent.
  useEffect(() => {
    const speech = snapshot?.settings.speech ?? null;
    speechSettingsRef.current = speech;
    if (usesLiveAzure(speech)) {
      preloadLiveAzure();
    }
  }, [snapshot]);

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
      setNotice("message" in data ? data.message : "Réglages indisponibles.");
      return;
    }
    setSnapshot(data);
  }, []);

  useEffect(() => {
    // Chargement initial des réglages depuis le serveur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSettings();
  }, [loadSettings]);

  /**
   * Un tour : un message de l'enfant, ou (`text` null) le début d'une séance avec le prof.
   * Avec un profil, le serveur garde la séance et son historique ; sans profil, test de voix.
   */
  const sendTurn = useCallback(
    async (
      text: string | null,
      image: string | null,
      options: { answer?: { exerciseId: string; value: string }; via?: "voix" | "ecrit"; humeur?: Humeur } = {},
    ) => {
      const trimmed = text?.trim() ?? "";
      const start = text === null;
      if ((!start && trimmed === "") || (start && profileId === null)) {
        return;
      }
      // Nouveau tour : les `<etape/>` à venir visent le visuel de ce tour.
      visualTurnRef.current = { arrived: false, pending: 0 };
      const history: Message[] = start
        ? messagesRef.current
        : [...messagesRef.current, { role: "user", text: trimmed, image: image ?? undefined }];
      messagesRef.current = history;
      setMessages(history);
      setDraft("");
      setPendingImage(null);
      setNotice(null);
      setStatus("thinking");
      setStreamingText("");
      timingRef.current.firstAudioDone = false;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let answer = "";
      const notes: Message[] = [];
      const onEvent = (event: TurnEvent) => {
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
            // Pas de nouveau visuel dans ce tour : les étapes visent celui du tableau.
            if (!visualTurnRef.current.arrived) {
              const pending = visualTurnRef.current.pending;
              visualTurnRef.current = { arrived: true, pending: 0 };
              if (pending > 0) moveVisual(pending);
            }
            break;
          case "error":
            setNotice(event.message);
            break;
          case "session":
            tutorSessionRef.current = event.sessionId;
            break;
          case "plan":
            setPlanView(event.plan);
            break;
          case "tool": {
            notes.push({ role: "note", text: describeTool(event.name, event.event) });
            const shown = event.event;
            if (shown.kind === "exercice") {
              const next: BoardState = {
                exercise: {
                  id: shown.id,
                  consigne: shown.consigne,
                  enonce: shown.enonce,
                  saisie: shown.saisie,
                  choix: shown.choix,
                  niveau: shown.niveau,
                  ecoute: shown.ecoute,
                  manipulation: shown.manipulation,
                  examen: shown.examen,
                  statut: "attente",
                  tentatives: 0,
                },
                visual: null,
              };
              // Mini-examen : la réponse (« ✓ Juste ! », « Noté ! ») reste un moment avant la question suivante.
              if (shown.examen !== null && shown.examen.numero > 1 && performance.now() - lastVerificationRef.current < 3000) {
                setTimeout(() => setBoard(next), 1500);
              } else {
                setBoard(next);
              }
            } else if (shown.kind === "visuel") {
              const turn = visualTurnRef.current;
              turn.arrived = true;
              const step = shown.anime === true ? Math.min(turn.pending, shown.etapes) : null;
              setBoard((b) => ({ ...b, visual: { spec: shown.spec, description: shown.description, etapes: shown.etapes, step } }));
            }
            break;
          }
          case "verification":
            lastVerificationRef.current = performance.now();
            setBoard((b) =>
              b.exercise?.id === event.exerciseId
                ? { ...b, exercise: { ...b.exercise, statut: event.statut, tentatives: event.tentative } }
                : b,
            );
            break;
          case "cue": {
            const expression = expressionOf(event.cue);
            if (expression !== null) {
              stageRef.current?.showEmotion(expression);
            }
            break;
          }
          case "status":
            break;
        }
      };
      try {
        if (profileId !== null) {
          await runTutorTurn(
            {
              childId: profileId,
              sessionId: tutorSessionRef.current,
              ...(start ? { start: true } : options.answer !== undefined ? { answer: options.answer } : { text: trimmed }),
              ...(options.via !== undefined ? { via: options.via } : {}),
              ...(options.humeur !== undefined ? { humeur: options.humeur } : {}),
              ...(image !== null ? { image } : {}),
            },
            onEvent,
            controller.signal,
          );
        } else {
          await runTurn(
            {
              avatar,
              messages: history.flatMap((m) => (m.role === "note" ? [] : [{ role: m.role, text: m.text }])),
              image: image ?? undefined,
            },
            onEvent,
            controller.signal,
          );
        }
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) {
          setNotice(e instanceof Error ? e.message : String(e));
        }
      }
      const said = answer.replace(/\s+/g, " ").trim();
      if (said !== "" || notes.length > 0) {
        const withAnswer: Message[] = [
          ...messagesRef.current,
          ...(said !== "" ? [{ role: "assistant" as const, text: said }] : []),
          ...notes,
        ];
        messagesRef.current = withAnswer;
        setMessages(withAnswer);
      }
      setStreamingText("");
      if (!(playerRef.current?.speaking ?? false)) {
        setStatus((s) => (s === "thinking" ? "idle" : s));
      }
    },
    [avatar, profileId, setStatus, moveVisual],
  );

  /** Nouvelle séance avec le prof : on oublie la séance en cours, le prof fait l'accueil. */
  const startSession = useCallback(() => {
    playerRef.current?.unlock();
    playerRef.current?.stop();
    tutorSessionRef.current = null;
    messagesRef.current = [];
    setMessages([]);
    setBoard(EMPTY_BOARD);
    setPlanView(null);
    setSubtitle({ sentence: null, wordIndex: -1 });
    timingRef.current.releaseAt = performance.now();
    setMetrics({});
    void sendTurn(null, null);
  }, [sendTurn]);

  const stopListening = useCallback(async () => {
    const recorder = recorderRef.current;
    if (recorder === null || !listeningRef.current) {
      return;
    }
    listeningRef.current = false;
    // Le délai ressenti part du relâchement (fin d'écoute comprise).
    const releasedAt = performance.now();
    if (startingRef.current !== null) {
      await startingRef.current.catch(() => undefined);
    }
    const live = liveRef.current;
    liveRef.current = null;
    if (!recorder.recording || recorder.elapsedMs < MIN_RECORDING_MS) {
      // Appui accidentel : on revient au repos, sans message.
      recorder.cancel();
      live?.abort();
      setLiveText("");
      setStatus((s) => (s === "listening" ? "idle" : s));
      return;
    }
    setStatus("transcribing");
    const recording = await recorder.stop(RELEASE_TAIL_MS);
    if (recording === null) {
      live?.abort();
      setLiveText("");
      setStatus("idle");
      return;
    }
    timingRef.current.releaseAt = releasedAt;
    // Indice de contexte : la dernière question du prof aide à reconnaître un mot seul.
    const lastProf = [...messagesRef.current].reverse().find((m) => m.role === "assistant");
    const hint = lastProf?.text.slice(-400) ?? "";
    const results: EngineResult[] = [];
    let usedEngine: SpeechEngine | undefined;
    let text: string | null = null;
    try {
      if (live !== null) {
        try {
          text = await live.finish();
          usedEngine = "azure";
          results.push({
            engine: "azure",
            ok: true,
            text,
            ms: Math.round(performance.now() - releasedAt),
            detail: "Azure fr-CA en direct",
          });
        } catch (e) {
          results.push({
            engine: "azure",
            ok: false,
            text: "",
            ms: Math.round(performance.now() - releasedAt),
            detail: e instanceof Error ? e.message : String(e),
          });
        }
      }
      if (text === null) {
        // Envoi du WAV : Whisper, mode comparaison, ou relais quand Azure en direct échoue.
        const { ok, data } = await transcribeUpload(
          recording.samples,
          hint,
          live !== null ? "whisper" : undefined,
        );
        results.push(...(data.results ?? []));
        usedEngine = data.engine;
        if (!ok) {
          setMetrics((m) => ({ ...m, recognition: results, usedEngine }));
          setLiveText("");
          setNotice(data.error ?? "Reconnaissance vocale impossible.");
          setStatus("idle");
          return;
        }
        text = data.text ?? "";
      }
      setMetrics((m) => ({
        ...m,
        audioSeconds: recording.samples.length / SPEECH_SAMPLE_RATE,
        recognition: results,
        usedEngine,
      }));
      setLiveText("");
      if (text.trim() === "") {
        setNotice("Je n'ai rien entendu. Essaie encore en parlant près du micro.");
        setStatus("idle");
        return;
      }
      await sendTurn(text, null, { via: "voix" });
    } catch (e) {
      setLiveText("");
      setNotice(e instanceof Error ? e.message : String(e));
      setStatus("idle");
    }
  }, [sendTurn, setStatus]);

  const startListening = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder === null || listeningRef.current) {
      return;
    }
    listeningRef.current = true;
    setMicMode("hold");
    // Pré-écoute : ce que l'enfant a dit juste avant d'appuyer, mais jamais la voix du prof.
    const preRollMs = playerRef.current?.speaking
      ? 0
      : Math.min(PRE_ROLL_MAX_MS, performance.now() - profQuietSinceRef.current);
    // Parler coupe le prof : on arrête la voix et la réponse en cours.
    playerRef.current?.unlock();
    playerRef.current?.stop();
    abortRef.current?.abort();
    setNotice(null);
    setMetrics({});
    setLiveText("");
    setStatus("listening");
    // Azure en direct : la session s'ouvre pendant que l'enfant commence à parler.
    let live: LiveAzureRecognizer | null = null;
    if (usesLiveAzure(speechSettingsRef.current)) {
      const lastProf = [...messagesRef.current].reverse().find((m) => m.role === "assistant");
      live = new LiveAzureRecognizer({
        phrases: phrasesFromHint(lastProf?.text.slice(-400) ?? ""),
        onText: setLiveText,
      });
    }
    liveRef.current = live;
    const starting = recorder
      .start({
        maxMs: 30_000,
        preRollMs,
        onAutoStop: () => void stopListening(),
        onChunk: live === null ? undefined : (samples) => live.write(samples),
      })
      .then(() => setMicInfo(recorder.info))
      .catch(() => {
        live?.abort();
        if (liveRef.current === live) {
          liveRef.current = null;
        }
        listeningRef.current = false;
        setNotice("Le micro n'est pas autorisé. Vérifie les permissions du navigateur.");
        setStatus("idle");
      })
      .finally(() => {
        startingRef.current = null;
      });
    startingRef.current = starting;
  }, [setStatus, stopListening]);

  /** Appui sur le bouton micro ou la barre d'espace. */
  const pressMic = useCallback(() => {
    const action = onPress({
      listening: listeningRef.current,
      busy: statusRef.current === "transcribing",
    });
    pressRef.current = { at: performance.now(), startedListening: action === "start" };
    if (action === "start") {
      startListening();
    } else if (action === "stop") {
      void stopListening();
    }
  }, [startListening, stopListening]);

  /** Relâchement : envoie si le bouton a été maintenu, sinon attend un deuxième clic. */
  const releaseMic = useCallback(() => {
    const press = pressRef.current;
    pressRef.current = null;
    if (press === null) {
      return;
    }
    const action = onRelease(press.startedListening, performance.now() - press.at);
    if (action === "stop") {
      void stopListening();
    } else if (action === "keep-listening") {
      setMicMode("click");
    }
  }, [stopListening]);

  // Barre d'espace : mêmes règles que le bouton (sauf pendant la saisie de texte).
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isTypingTarget(event.target)) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        pressMic();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isTypingTarget(event.target)) {
        return;
      }
      event.preventDefault();
      releaseMic();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [pressMic, releaseMic]);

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
      setNotice("error" in data ? (data.error ?? data.message ?? "Erreur") : "Erreur");
      return;
    }
    setSnapshot(data);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const conversation = snapshot?.settings.tasks.conversation;
  const speech = snapshot?.settings.speech;
  const effectiveModel = conversation?.model ?? snapshot?.resolvedConversationModel ?? null;
  const effectiveModelInfo = snapshot?.models.find((m) => m.slug === effectiveModel);
  const modelLevels = effectiveModelInfo?.reasoningLevels ?? [];
  const fastTier = effectiveModelInfo?.fastTier ?? null;
  const listening = status === "listening";
  const micLabel =
    status === "transcribing"
      ? { main: "Je lis…", sub: "un instant" }
      : listening
        ? micMode === "click"
          ? { main: "Je t'écoute…", sub: "clique pour envoyer" }
          : { main: "Je t'écoute…", sub: "relâche pour envoyer" }
        : { main: "Parle au prof", sub: "clique ou maintiens" };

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
          {profile !== null && planView !== null && planView.humeur === null && planView.etapes[0]?.courante === true && (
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
