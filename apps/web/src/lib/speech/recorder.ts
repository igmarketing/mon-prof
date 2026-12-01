/**
 * Micro « maintenir pour parler » : enregistre pendant que le bouton (ou la barre
 * d'espace) est enfoncé, 30 secondes maximum. Le micro reste ouvert entre deux
 * tours pour éviter un délai au démarrage.
 */
export class PushToTalkRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private onAutoStop: (() => void) | null = null;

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
    this.onAutoStop = onAutoStop ?? null;
    this.recorder.start();
    this.timer = setTimeout(() => this.onAutoStop?.(), maxMs);
  }

  stop(): Promise<Blob | null> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const recorder = this.recorder;
    if (recorder === null || recorder.state !== "recording") {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      recorder.addEventListener(
        "stop",
        () => {
          const blob = new Blob(this.chunks, { type: recorder.mimeType || "audio/webm" });
          resolve(blob.size > 0 ? blob : null);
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
