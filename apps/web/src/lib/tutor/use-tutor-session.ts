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
import type { Humeur } from "@mon-prof/tutor/plan";
import { type BoardState, EMPTY_BOARD } from "@/components/board";
import { afterTurn, touchChoice, untouchChoice, withBoardChoice, withVisual } from "@/lib/tutor/board-state";


/**
 * Logique d'une séance avec le prof, partagée par l'écran de séance de l'enfant (/enfant) et le
 * prototype (/proto) : avatar 3D, voix phrase par phrase, micro (Azure en direct ou Whisper),
 * tours avec le serveur, tableau (exercice, visuel), plan de séance, dictée. Aucune donnée
 * d'enfant n'est gardée dans le navigateur au-delà de la page.
 */

export type Avatar = "femme" | "homme";
export type Status = "idle" | "listening" | "transcribing" | "thinking" | "speaking";
export type SpeechEngine = "whisper" | "azure";
/** « hold » : bouton maintenu (relâcher envoie) ; « click » : deuxième clic pour envoyer. */
export type MicMode = "hold" | "click";

export interface Message {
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
export const CUE_EXPRESSION: Record<string, EmotionExpression | null> = {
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

export function expressionOf(cue: AvatarCue): EmotionExpression | null {
  if (cue.kind === "etape") return null;
  return CUE_EXPRESSION[`${cue.kind}:${cue.name}`] ?? null;
}

/** Délai avant une balise placée au milieu d'une phrase : début du mot qui la suit. */
export function cueDelayMs(sentence: SpokenSentence, at: number): number {
  if (at <= 0) {
    return 0;
  }
  const word = sentence.words.find((w) => w.start >= at);
  return word === undefined ? 0 : word.t / sentence.playbackRate;
}

/** Ce que le parent voit d'un outil (jamais le contenu d'une alerte). */
export function describeTool(name: string, event: ToolEvent): string {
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
    case "memoire":
      return `Mémoire consultée : ${event.trouves} souvenir${event.trouves > 1 ? "s" : ""} trouvé${event.trouves > 1 ? "s" : ""}`;
    case "fin_seance":
      return "Séance terminée";
    case "etape":
      return `Étape de la séance : ${event.etape} (${event.etoiles} étoile${event.etoiles > 1 ? "s" : ""})`;
    case "exercice":
      return `Exercice (niveau ${event.niveau}) : ${event.enonce}`;
    case "visuel":
      return `Visuel : ${event.description}`;
    case "choix":
      return `Boutons au tableau : « ${event.question} » (${event.options.map((o) => o.libelle).join(" · ")})`;
    case "ecole":
      return `Noté pour l'école : ${event.type === "en_classe" ? "en classe" : event.type === "difficulte" ? "difficile" : "ça va bien"} (${event.matiere === "francais" ? "français" : "maths"})`;
    case "refus":
      return `${name} refusé par le code : ${event.erreur}`;
  }
}

export interface ModelOption {
  slug: string;
  displayName: string;
  reasoningLevels: string[];
  fastTier: { id: string; description: string } | null;
}

export interface SettingsSnapshot {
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

export interface EngineResult {
  engine: SpeechEngine;
  ok: boolean;
  text: string;
  ms: number;
  detail: string;
}

export interface Metrics {
  server?: TurnMetrics;
  audioSeconds?: number;
  recognition?: EngineResult[];
  usedEngine?: SpeechEngine;
  perceivedMs?: number;
}

export interface TranscribeResponse {
  text?: string;
  error?: string;
  engine?: SpeechEngine;
  audioSeconds?: number;
  results?: EngineResult[];
}

export type SpeechSettings = SettingsSnapshot["settings"]["speech"];

/** Préférence de ce navigateur : filtre de bruit et gain automatique (désactivés par défaut). */
export const MIC_PROCESSING_KEY = "monprof.proto.micProcessing";

export function readMicProcessing(): boolean {
  try {
    return window.localStorage.getItem(MIC_PROCESSING_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeMicProcessing(enabled: boolean): void {
  try {
    window.localStorage.setItem(MIC_PROCESSING_KEY, enabled ? "1" : "0");
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour cette page seulement.
  }
}

/** Micro Bluetooth en mode « mains libres » : qualité téléphone, la reconnaissance en souffre. */
export function isHandsFreeMic(info: MicInfo): boolean {
  return /hands-?free|mains[ -]libres/i.test(info.label) || (info.deviceSampleRate !== null && info.deviceSampleRate < 16_000);
}

export function describeMic(info: MicInfo): string {
  const rate = info.deviceSampleRate !== null ? `${info.deviceSampleRate / 1000} kHz`.replace(".", ",") : "fréquence inconnue";
  const filters =
    info.noiseSuppression === true || info.autoGainControl === true ? "filtres du navigateur actifs" : "audio brut";
  return `${info.label || "Micro"} · ${rate} · ${filters}`;
}

/** Azure en direct : moteur Azure choisi, hors mode comparaison. */
export function usesLiveAzure(speech: SpeechSettings | null): boolean {
  return speech !== null && speech.engine === "azure" && !speech.compare;
}

/** Transcription par envoi du WAV au serveur (Whisper, comparaison, ou relais). */
export async function transcribeUpload(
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
export const REQUIRED_EXPRESSIONS = ["aa", "ih", "ou", "ee", "oh", "blink", "happy", "relaxed", "surprised", "sad"];

/** Voix fr-CA du catalogue Azure (docs/voix-avatar.md). */
export const VOICE_OPTIONS: Record<Avatar, { value: string; label: string }[]> = {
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

export const STATUS_LABEL: Record<Status, string> = {
  idle: "Prêt",
  listening: "J'écoute…",
  transcribing: "Je lis ce que tu as dit…",
  thinking: "Le prof réfléchit…",
  speaking: "Le prof parle",
};

export const ENGINE_LABEL: Record<SpeechEngine, string> = {
  whisper: "Whisper",
  azure: "Azure fr-CA",
};

export function seconds(ms: number | null | undefined): string {
  return ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(2).replace(".", ",")} s`;
}

export async function imageToDataUrl(file: File, maxSide = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}



export function useTutorSession({ profiles }: { profiles: ProtoProfile[] }) {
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
  /** Le prof a terminé la séance (outil `terminer_seance`). */
  const [ended, setEnded] = useState(false);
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
      options: {
        answer?: { exerciseId: string; value: string };
        via?: "voix" | "ecrit";
        humeur?: Humeur;
        /** Bouton touché au tableau (son libellé est `text`). */
        choix?: { id: string; option: string };
      } = {},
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
      // Il répond : les boutons au tableau se figent (le touché en couleur) jusqu'à la réponse du prof.
      if (!start) setBoard((b) => touchChoice(b, options.choix?.option ?? null));

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let answer = "";
      /** Le tour a échoué (réseau, serveur, modèle) : les boutons touchés redeviennent touchables. */
      let failed = false;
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
            if (event.code !== "tts_failed") failed = true;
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
                  francais: shown.francais,
                  statut: "attente",
                  tentatives: 0,
                },
                visual: null,
                choice: null,
              };
              // Mini-examen : la réponse (« ✓ Juste ! », « Noté ! ») reste un moment avant la question suivante.
              if (shown.examen !== null && shown.examen.numero > 1 && performance.now() - lastVerificationRef.current < 3000) {
                setTimeout(() => setBoard(next), 1500);
              } else {
                setBoard(next);
              }
            } else if (shown.kind === "choix") {
              setBoard((b) => withBoardChoice(b, { id: shown.id, question: shown.question, grille: shown.grille, options: shown.options }));
            } else if (shown.kind === "fin_seance") {
              setEnded(true);
            } else if (shown.kind === "visuel") {
              const turn = visualTurnRef.current;
              turn.arrived = true;
              const step = shown.anime === true ? Math.min(turn.pending, shown.etapes) : null;
              setBoard((b) => withVisual(b, { spec: shown.spec, description: shown.description, etapes: shown.etapes, step }));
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
              ...(options.choix !== undefined ? { choix: options.choix } : {}),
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
          failed = true;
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
      // Les boutons auxquels il a répondu s'en vont ; ceux que le prof vient de mettre restent. Un tour
      // interrompu par un nouveau tour ne touche à rien ; un tour raté rend les boutons à l'enfant.
      if (!controller.signal.aborted) setBoard(failed ? untouchChoice : afterTurn);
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
    setEnded(false);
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

  return {
    ended,
    canvasRef,
    conversationRef,
    stageRef,
    playerRef,
    recorderRef,
    liveRef,
    speechSettingsRef,
    abortRef,
    startingRef,
    messagesRef,
    statusRef,
    listeningRef,
    pressRef,
    timingRef,
    profQuietSinceRef,
    avatar,
    setAvatar,
    profileId,
    setProfileId,
    profile,
    tutorSessionRef,
    board,
    setBoard,
    lastVerificationRef,
    planView,
    setPlanView,
    visualTurnRef,
    moveVisual,
    advanceVisual,
    vrmUrls,
    setVrmUrls,
    vrmState,
    setVrmState,
    status,
    setStatusState,
    micMode,
    setMicMode,
    messages,
    setMessages,
    streamingText,
    setStreamingText,
    liveText,
    setLiveText,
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
    setNotice,
    dictationAudioRef,
    playDictation,
    snapshot,
    setSnapshot,
    settingsOpen,
    setSettingsOpen,
    savedNotice,
    setSavedNotice,
    setStatus,
    loadSettings,
    sendTurn,
    startSession,
    stopListening,
    startListening,
    pressMic,
    releaseMic,
    onVrmFile,
    onImageFile,
    saveSettings,
    conversation,
    speech,
    effectiveModel,
    effectiveModelInfo,
    modelLevels,
    fastTier,
    listening,
    micLabel,
  };
}
