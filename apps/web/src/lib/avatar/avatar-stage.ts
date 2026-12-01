import { type VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CLOSED_MOUTH, MOUTH_KEYS, type MouthShape, smoothMouth } from "./lip-sync";

/** Fournit la forme de bouche visée à chaque image (ou `null` quand le prof ne parle pas). */
export type MouthSource = () => MouthShape | null;

/** Expressions d'émotion des modèles VRoid (docs/voix-avatar.md). */
export type EmotionExpression = "happy" | "relaxed" | "surprised" | "sad";

export interface AvatarStageOptions {
  /** Mouvements réduits (prefers-reduced-motion ou mode calme). */
  reducedMotion?: boolean;
}

/**
 * Scène three.js de l'avatar VRM : cadrage du haut du corps, pose de repos,
 * respiration, clignements, regard vers l'enfant et bouche synchronisée.
 */
export class AvatarStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  private readonly clock = new THREE.Clock();
  private readonly resizeObserver: ResizeObserver;
  private vrm: VRM | null = null;
  private frame = 0;
  private mouth: MouthShape = { ...CLOSED_MOUTH };
  private mouthSource: MouthSource = () => null;
  private thinking = false;
  private thinkingAmount = 0;
  private elapsed = 0;
  private nextBlinkAt = 2;
  private blinkStartedAt = -1;
  /** Émotion en cours : montée rapide, tenue courte, puis retour au neutre. */
  private emotion: { name: EmotionExpression; startedAt: number; holdS: number; peak: number } | null = null;
  /** Sens de rotation qui baisse les bras (inversé pour les modèles VRM 0.x). */
  private armSign: 1 | -1 = 1;
  private readonly reducedMotion: boolean;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: AvatarStageOptions = {},
  ) {
    this.reducedMotion = options.reducedMotion ?? false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(0.8, 1.6, 2);
    this.scene.add(key, new THREE.AmbientLight(0xffffff, 1.1));

    this.camera.position.set(0, 1.35, 2.2);
    this.camera.lookAt(0, 1.3, 0);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.loop();
  }

  setMouthSource(source: MouthSource): void {
    this.mouthSource = source;
  }

  setThinking(thinking: boolean): void {
    this.thinking = thinking;
  }

  /**
   * Montre une émotion (balise du prof) : courte et discrète (célébration de 1,5 s au plus),
   * plus légère encore en mouvements réduits. La tristesse reste faible (empathie seulement).
   */
  showEmotion(name: EmotionExpression, holdS = 1.2): void {
    const base = name === "sad" ? 0.35 : 0.65;
    this.emotion = {
      name,
      startedAt: this.elapsed,
      holdS: Math.min(holdS, 1.5),
      peak: this.reducedMotion ? base * 0.6 : base,
    };
  }

  /** Poids de l'émotion en cours (0 à `peak`). */
  private emotionWeight(): number {
    const e = this.emotion;
    if (e === null) {
      return 0;
    }
    const t = this.elapsed - e.startedAt;
    const RISE_S = 0.25;
    const FALL_S = 0.6;
    if (t < RISE_S) {
      return e.peak * (t / RISE_S);
    }
    if (t < RISE_S + e.holdS) {
      return e.peak;
    }
    const fall = (t - RISE_S - e.holdS) / FALL_S;
    if (fall >= 1) {
      this.emotion = null;
      return 0;
    }
    return e.peak * (1 - fall);
  }

  async load(url: string): Promise<void> {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(url);
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (vrm === undefined) {
      throw new Error("Ce fichier n'est pas un modèle VRM.");
    }
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((object) => {
      object.frustumCulled = false;
    });

    if (this.vrm !== null) {
      this.scene.remove(this.vrm.scene);
      VRMUtils.deepDispose(this.vrm.scene);
    }
    this.vrm = vrm;
    this.scene.add(vrm.scene);
    if (vrm.lookAt) {
      vrm.lookAt.target = this.camera;
    }
    this.armSign = this.detectArmSign(vrm);
    this.applyRestPose(0);
    vrm.update(0);
    this.frameUpperBody();
  }

  /**
   * Les repères des os diffèrent entre VRM 0.x et 1.0 : on essaie de baisser le bras
   * gauche et on regarde si la main finit sous l'épaule. Sinon, on inverse le sens.
   */
  private detectArmSign(vrm: VRM): 1 | -1 {
    const upperArm = vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
    const hand = vrm.humanoid.getNormalizedBoneNode("leftHand");
    if (upperArm === null || hand === null) {
      return 1;
    }
    const saved = upperArm.rotation.clone();
    upperArm.rotation.set(0, 0, -1.22);
    upperArm.updateMatrixWorld(true);
    const shoulder = upperArm.getWorldPosition(new THREE.Vector3());
    const wrist = hand.getWorldPosition(new THREE.Vector3());
    upperArm.rotation.copy(saved);
    upperArm.updateMatrixWorld(true);
    return wrist.y < shoulder.y ? 1 : -1;
  }

  /** Expressions offertes par le modèle (pour vérifier aa, ih, ou, ee, oh, blink…). */
  availableExpressions(): string[] {
    const manager = this.vrm?.expressionManager;
    if (manager === undefined || manager === null) {
      return [];
    }
    return manager.expressions.map((e) => e.expressionName);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    if (this.vrm !== null) {
      VRMUtils.deepDispose(this.vrm.scene);
    }
    this.renderer.dispose();
  }

  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.frameUpperBody();
  }

  /** Cadre la tête et le haut du torse, quelle que soit la taille du personnage. */
  private frameUpperBody(): void {
    const head = this.vrm?.humanoid.getNormalizedBoneNode("head");
    if (head === null || head === undefined) {
      return;
    }
    const headPos = new THREE.Vector3();
    head.getWorldPosition(headPos);
    const target = new THREE.Vector3(0, headPos.y - 0.12, 0);
    // Hauteur visible voulue : environ 0,75 m (tête + épaules + torse).
    const visibleHeight = 0.75;
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    let distance = visibleHeight / 2 / Math.tan(fov / 2);
    // Écran étroit : reculer pour garder les épaules.
    const minWidth = 0.6;
    const neededForWidth = minWidth / 2 / Math.tan(fov / 2) / this.camera.aspect;
    distance = Math.max(distance, neededForWidth);
    this.camera.position.set(0, target.y + 0.03, distance);
    this.camera.lookAt(target);
  }

  /** Bras le long du corps (les modèles VRoid sont en T), respiration et petits mouvements de tête. */
  private applyRestPose(t: number): void {
    const humanoid = this.vrm?.humanoid;
    if (humanoid === undefined) {
      return;
    }
    const motion = this.reducedMotion ? 0.4 : 1;
    const bone = (name: Parameters<typeof humanoid.getNormalizedBoneNode>[0]) =>
      humanoid.getNormalizedBoneNode(name);

    const leftUpperArm = bone("leftUpperArm");
    const rightUpperArm = bone("rightUpperArm");
    const leftLowerArm = bone("leftLowerArm");
    const rightLowerArm = bone("rightLowerArm");
    const breath = Math.sin((t * Math.PI * 2) / 4.2);
    const s = this.armSign;
    if (leftUpperArm) leftUpperArm.rotation.set(0, 0, s * (-1.22 + breath * 0.01 * motion));
    if (rightUpperArm) rightUpperArm.rotation.set(0, 0, s * (1.22 - breath * 0.01 * motion));
    if (leftLowerArm) leftLowerArm.rotation.set(0, s * -0.25, 0);
    if (rightLowerArm) rightLowerArm.rotation.set(0, s * 0.25, 0);

    const spine = bone("spine");
    const chest = bone("chest") ?? bone("upperChest");
    if (spine) spine.rotation.x = breath * 0.012 * motion;
    if (chest) chest.rotation.x = breath * 0.008 * motion;

    const neck = bone("neck");
    const head = bone("head");
    const sway = motion * (this.reducedMotion ? 0.5 : 1);
    if (neck) {
      neck.rotation.y = Math.sin(t * 0.37) * 0.035 * sway;
      neck.rotation.x = Math.sin(t * 0.23 + 1.3) * 0.02 * sway;
    }
    if (head) {
      // Pendant la réflexion : tête légèrement penchée.
      head.rotation.z = Math.sin(t * 0.29 + 0.7) * 0.02 * sway + this.thinkingAmount * 0.12;
      head.rotation.x = -this.thinkingAmount * 0.06;
    }
  }

  private updateBlink(): number {
    if (this.blinkStartedAt < 0 && this.elapsed >= this.nextBlinkAt) {
      this.blinkStartedAt = this.elapsed;
    }
    if (this.blinkStartedAt < 0) {
      return 0;
    }
    const BLINK_S = 0.16;
    const p = (this.elapsed - this.blinkStartedAt) / BLINK_S;
    if (p >= 1) {
      this.blinkStartedAt = -1;
      // Prochain clignement dans 2 à 6 secondes.
      this.nextBlinkAt = this.elapsed + 2 + Math.random() * 4;
      return 0;
    }
    return Math.sin(p * Math.PI);
  }

  private loop = (): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.elapsed += dt;
    const vrm = this.vrm;
    if (vrm !== null) {
      const thinkingTarget = this.thinking ? 1 : 0;
      this.thinkingAmount += (thinkingTarget - this.thinkingAmount) * (1 - Math.exp(-dt / 0.4));
      this.applyRestPose(this.elapsed);

      const target = this.mouthSource() ?? CLOSED_MOUTH;
      this.mouth = smoothMouth(this.mouth, target, dt * 1000);
      const manager = vrm.expressionManager;
      if (manager) {
        for (const key of MOUTH_KEYS) {
          manager.setValue(key, this.mouth[key]);
        }
        manager.setValue("blink", this.updateBlink());
        const weight = this.emotionWeight();
        const emotion = this.emotion?.name ?? null;
        for (const name of ["happy", "surprised", "sad"] as const) {
          manager.setValue(name, emotion === name ? weight : 0);
        }
        manager.setValue("relaxed", Math.max(this.thinkingAmount * 0.35, emotion === "relaxed" ? weight : 0));
      }
      vrm.update(dt);
    }
    this.renderer.render(this.scene, this.camera);
  };
}
