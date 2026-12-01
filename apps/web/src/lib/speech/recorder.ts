export interface Recording {
  blob: Blob;
  durationMs: number;
}

/**
 * Micro de l'enfant : enregistre entre `start` et `stop`, 30 secondes maximum.
 * Le micro reste ouvert entre deux tours pour éviter un délai au démarrage.
 */
export class PushToTalkRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  get recording(): boolean {
    return this.recorder?.state === "recording";
  }

  async start(maxMs = 30_000, onAutoStop?: () => void): Promise<void> {
    if (this.recording) {
      return;
    }
    if (this.stream === null) {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    }
    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "";
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) {
        this.chunks.push(event.data);
      }
    });
    this.recorder.start();
    this.startedAt = performance.now();
    this.timer = setTimeout(() => onAutoStop?.(), maxMs);
  }

  /** Arrête l'enregistrement. `null` si rien n'était en cours ou si l'audio est vide. */
  stop(): Promise<Recording | null> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const recorder = this.recorder;
    if (recorder === null || recorder.state !== "recording") {
      return Promise.resolve(null);
    }
    const durationMs = performance.now() - this.startedAt;
    return new Promise((resolve) => {
      recorder.addEventListener(
        "stop",
        () => {
          const blob = new Blob(this.chunks, { type: recorder.mimeType || "audio/webm" });
          resolve(blob.size > 0 ? { blob, durationMs } : null);
        },
        { once: true },
      );
      recorder.stop();
    });
  }

  dispose(): void {
    void this.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
