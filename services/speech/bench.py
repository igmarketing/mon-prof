"""Mesure de la qualité et du délai de Whisper sur ce processeur, pour choisir le modèle.

Exemple (dans le conteneur, sur le VPS) :
    python bench.py /tmp/audio/*.webm --models small medium large-v3-turbo --beam-sizes 1 5

Les fichiers audio de test ne sont jamais conservés dans le dépôt.
"""

from __future__ import annotations

import argparse
import os
import statistics
import time

from faster_whisper import WhisperModel


def main() -> None:
    parser = argparse.ArgumentParser(description="Qualité et délai de faster-whisper par modèle")
    parser.add_argument("audio", nargs="+", help="fichiers audio (webm, wav, mp3…)")
    parser.add_argument("--models", nargs="+", default=["small", "medium", "large-v3-turbo"])
    parser.add_argument("--beam-sizes", nargs="+", type=int, default=[1])
    parser.add_argument("--runs", type=int, default=2, help="passages par fichier (médiane)")
    parser.add_argument("--compute-type", default=os.environ.get("WHISPER_COMPUTE_TYPE", "int8"))
    args = parser.parse_args()

    print(f"Processeurs disponibles : {os.cpu_count()}")
    for name in args.models:
        load_start = time.perf_counter()
        model = WhisperModel(name, device="cpu", compute_type=args.compute_type)
        print(f"\n=== {name} ({args.compute_type}), chargement {time.perf_counter() - load_start:.1f} s")
        for beam in args.beam_sizes:
            medians: list[float] = []
            print(f"  beam {beam}")
            for path in args.audio:
                timings: list[float] = []
                text = ""
                for _ in range(args.runs):
                    start = time.perf_counter()
                    segments, _info = model.transcribe(
                        path,
                        language="fr",
                        beam_size=beam,
                        vad_filter=True,
                        condition_on_previous_text=False,
                    )
                    text = " ".join(s.text.strip() for s in segments).strip()
                    timings.append(time.perf_counter() - start)
                median = statistics.median(timings)
                medians.append(median)
                print(f"    {median:5.2f} s  {os.path.basename(path):<14} « {text} »")
            print(f"    médiane globale : {statistics.median(medians):.2f} s")


if __name__ == "__main__":
    main()
