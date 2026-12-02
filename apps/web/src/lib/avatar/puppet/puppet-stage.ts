import type { MouthFrame } from "@/lib/avatar/lip-sync";
import {
  EXPRESSION_HOLD_S,
  EXPRESSIONS,
  type ExpressionName,
  type EyeVariant,
  faceAt,
  MODE_EXPRESSION,
  type MouthVariant,
  REACTIONS,
  type StageMode,
  visemeMouth,
  volumeMouth,
} from "./expressions";

/** Fournit la bouche à chaque image (ou `null` quand le prof se tait). */
export type MouthSource = () => MouthFrame | null;

export interface PuppetStageOptions {
  /** Mouvements réduits (prefers-reduced-motion ou mode calme) : le buste ne bouge pas. */
  reducedMotion?: boolean;
}

/** Durée minimale d'une bouche : évite le scintillement entre deux sons très courts. */
const MOUTH_HOLD_MS = 45;

/**
 * Anime le prof illustré (composant `PuppetProf`) : clignements, bouche qui suit chaque son,
 * expressions passagères et de fond, respiration et petits mouvements du buste.
 * Les yeux et la bouche sont des images superposées au portrait : on montre la bonne.
 */
export class PuppetStage {
  private readonly eyes = new Map<string, HTMLElement>();
  private readonly mouths = new Map<string, HTMLElement>();
  private readonly motion: HTMLElement | null;
  private readonly reducedMotion: boolean;
  private mouthSource: MouthSource = () => null;
  private mode: StageMode = "repos";
  private passing: { name: ExpressionName; until: number; startedAt: number } | null = null;
  private frame = 0;
  private start = performance.now();
  private nextBlinkAt = 1800;
  private blinkAt = -1;
  private doubleBlink = false;
  private shownEyes: EyeVariant = "base";
  private shownMouth: MouthVariant = "base";
  private mouthSince = 0;
  private tilt = 0;
  private lastTransform = "";

  constructor(
    private readonly root: HTMLElement,
    options: PuppetStageOptions = {},
  ) {
    this.reducedMotion = options.reducedMotion ?? false;
    for (const el of root.querySelectorAll<HTMLElement>("[data-eye]")) {
      this.eyes.set(el.dataset.eye ?? "", el);
    }
    for (const el of root.querySelectorAll<HTMLElement>("[data-mouth]")) {
      this.mouths.set(el.dataset.mouth ?? "", el);
    }
    this.motion = root.querySelector<HTMLElement>("[data-motion]");
    this.loop();
  }

  setMouthSource(source: MouthSource): void {
    this.mouthSource = source;
  }

  /** Expression de fond : au repos, à l'écoute de l'enfant, en réflexion, en pause. */
  setMode(mode: StageMode): void {
    this.mode = mode;
  }

  /** Expression passagère (balise du modèle ou réaction du code), puis retour au fond. */
  show(name: ExpressionName, holdS?: number): void {
    const now = performance.now() - this.start;
    const hold = holdS ?? EXPRESSION_HOLD_S[name] ?? 1.5;
    this.passing = { name, startedAt: now, until: now + hold * 1000 };
  }

  /** Réaction décidée par le code (réponse juste, presque, humeur). */
  react(kind: keyof typeof REACTIONS): void {
    this.show(REACTIONS[kind]);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
  }

  private loop = (): void => {
    this.frame = requestAnimationFrame(this.loop);
    const t = performance.now() - this.start;
    if (this.passing !== null && t > this.passing.until) {
      this.passing = null;
    }
    const name = this.passing?.name ?? MODE_EXPRESSION[this.mode];
    const expression = EXPRESSIONS[name];

    // Bouche : le son en cours, sinon celle de l'expression.
    const frame = this.mouthSource();
    const speaking =
      frame === null ? null : frame.kind === "viseme" ? visemeMouth(frame.id) : volumeMouth(frame.level);

    const face = faceAt(expression, speaking, this.blinkState(t));
    this.showEyes(face.eyes);
    if (face.mouth !== this.shownMouth && t - this.mouthSince >= MOUTH_HOLD_MS) {
      this.showMouth(face.mouth);
      this.mouthSince = t;
    }
    this.move(t, expression.tilt, expression.motion, speaking);
  };

  /** Clignement toutes les 2,5 à 6 s : mi-clos, fermés, mi-clos (parfois deux de suite). */
  private blinkState(t: number): "ouverts" | "mi" | "fermes" {
    if (this.blinkAt < 0 && t >= this.nextBlinkAt) {
      this.blinkAt = t;
    }
    if (this.blinkAt < 0 || t < this.blinkAt) {
      return "ouverts";
    }
    const e = t - this.blinkAt;
    if (e < 45) return "mi";
    if (e < 120) return "fermes";
    if (e < 165) return "mi";
    if (this.doubleBlink) {
      this.doubleBlink = false;
      this.blinkAt = t + 90;
      return "ouverts";
    }
    this.blinkAt = -1;
    this.doubleBlink = Math.random() < 0.15;
    this.nextBlinkAt = t + 2500 + Math.random() * 3500;
    return "ouverts";
  }

  private showEyes(variant: EyeVariant): void {
    if (variant === this.shownEyes) return;
    this.eyes.get(this.shownEyes)?.style.setProperty("visibility", "hidden");
    this.eyes.get(variant)?.style.setProperty("visibility", "visible");
    this.shownEyes = variant;
  }

  private showMouth(variant: MouthVariant): void {
    this.mouths.get(this.shownMouth)?.style.setProperty("visibility", "hidden");
    this.mouths.get(variant)?.style.setProperty("visibility", "visible");
    this.shownMouth = variant;
  }

  /** Respiration, léger balancement, inclinaison de l'expression et petits mouvements. */
  private move(t: number, tilt: number, motion: string, speaking: MouthVariant | null): void {
    if (this.motion === null) return;
    if (this.reducedMotion) {
      if (this.lastTransform !== "none") {
        this.motion.style.transform = "none";
        this.lastTransform = "none";
      }
      return;
    }
    const s = t / 1000;
    // L'inclinaison suit l'expression en douceur.
    this.tilt += (tilt - this.tilt) * 0.06;
    const breath = Math.sin((s * Math.PI * 2) / 4.2);
    const sway = Math.sin((s * Math.PI * 2) / 7.3) * 0.35 + Math.sin((s * Math.PI * 2) / 2.9) * 0.1;
    let y = 0;
    const since = this.passing === null ? 99 : s - this.passing.startedAt / 1000;
    if (motion === "sautille" && since < 0.7) {
      y -= Math.abs(Math.sin(since * Math.PI * 2.8)) * 9 * (1 - since / 0.7);
    } else if (motion === "rit" && since < 1.1) {
      y -= Math.abs(Math.sin(since * Math.PI * 7)) * 3.5 * (1 - since / 1.1);
    } else if (motion === "hoche") {
      y += Math.max(0, Math.sin(s * Math.PI * 2 * 0.7)) * 2.2;
    }
    if (speaking === "a" || speaking === "o") {
      y -= 1.2;
    }
    const transform = `translateY(${y.toFixed(2)}px) rotate(${(this.tilt + sway).toFixed(3)}deg) scale(1, ${(1 + breath * 0.004).toFixed(4)})`;
    if (transform !== this.lastTransform) {
      this.motion.style.transform = transform;
      this.lastTransform = transform;
    }
  }
}
