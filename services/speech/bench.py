"""Mesure du délai de Whisper sur ce processeur, pour choisir le modèle.

Exemple (dans le conteneur, sur le VPS) :
    python bench.py /tmp/enfant.webm --models small medium large-v3-turbo --runs 3

Le fichier audio de test n'est jamais conservé dans le dépôt.
"""

from __future__ import annotations

import argparse
import os
import statistics
import time

from faster_whisper import WhisperModel


def main() -> None:
    parser = argparse.ArgumentParser(description="Délai de faster-whisper par modèle")
    parser.add_argument("audio", help="fichier audio (webm, wav, mp3…)")
    parser.add_argument("--models", nargs="+", default=["small", "medium", "large-v3-turbo"])
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--compute-type", default=os.environ.get("WHISPER_COMPUTE_TYPE", "int8"))
    parser.add_argument("--beam-size", type=int, default=1)
    args = parser.parse_args()

    print(f"Processeurs disponibles : {os.cpu_count()}")
    for name in args.models:
        load_start = time.perf_counter()
        model = WhisperModel(name, device="cpu", compute_type=args.compute_type)
        load_s = time.perf_counter() - load_start

        timings: list[float] = []
        text = ""
        duration = 0.0
        for _ in range(args.runs):
            start = time.perf_counter()
            segments, info = model.transcribe(
                args.audio, language="fr", beam_size=args.beam_size, vad_filter=True
            )
            text = " ".join(s.text.strip() for s in segments).strip()
            timings.append(time.perf_counter() - start)
            duration = info.duration

        print(
            f"\n{name} ({args.compute_type}) : chargement {load_s:.1f} s, "
            f"audio {duration:.1f} s, médiane {statistics.median(timings):.2f} s "
            f"(min {min(timings):.2f}, max {max(timings):.2f})"
        )
        print(f"  « {text} »")


if __name__ == "__main__":
    main()
