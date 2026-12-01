/**
 * Processeur audio du micro (fil audio du navigateur) : envoie l'audio brut
 * par paquets d'environ 20 ms. Servi comme fichier de l'app (et non depuis un
 * `blob:`) pour respecter la politique de sécurité du contenu (`script-src 'self'`).
 * Chargé par src/lib/speech/recorder.ts.
 */
class MonProfCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.max(128, Math.round(sampleRate / 50));
    this.buffer = new Float32Array(this.size);
    this.length = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.length++] = channel[i];
        if (this.length === this.size) {
          const full = this.buffer;
          this.port.postMessage(full, [full.buffer]);
          this.buffer = new Float32Array(this.size);
          this.length = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("mon-prof-capture", MonProfCapture);
