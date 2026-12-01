"""Service « speech » de Mon Prof : reconnaissance vocale avec faster-whisper.

Aucun audio ni texte n'est conservé ou journalisé (données d'enfants).
La voix de secours (Pocket TTS) s'ajoutera ici en phase 6.
"""

from __future__ import annotations

import io
import os
import time
from contextlib import asynccontextmanager
from typing import Annotated

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from faster_whisper import WhisperModel

MODEL_NAME = os.environ.get("WHISPER_MODEL", "small")
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE_TYPE", "int8")
CPU_THREADS = int(os.environ.get("WHISPER_CPU_THREADS", "0"))  # 0 = automatique
BEAM_SIZE = int(os.environ.get("WHISPER_BEAM_SIZE", "1"))
MAX_AUDIO_BYTES = 5 * 1024 * 1024
MAX_HINT_CHARS = 500

_model: WhisperModel | None = None


def get_model() -> WhisperModel:
    if _model is None:
        raise HTTPException(status_code=503, detail="Modèle Whisper pas encore chargé.")
    return _model


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _model
    _model = WhisperModel(
        MODEL_NAME, device="cpu", compute_type=COMPUTE_TYPE, cpu_threads=CPU_THREADS
    )
    # Réchauffement : la première vraie requête ne paie pas l'initialisation.
    segments, _info = _model.transcribe(
        np.zeros(16_000, dtype=np.float32), language="fr", beam_size=1
    )
    list(segments)
    yield


app = FastAPI(title="Mon Prof speech", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok" if _model is not None else "loading", "model": MODEL_NAME}


@app.post("/transcribe")
def transcribe(
    audio: Annotated[UploadFile, File()],
    hint: Annotated[str | None, Form(max_length=MAX_HINT_CHARS)] = None,
) -> dict[str, object]:
    """Transcrit un court énoncé en français.

    `hint` : mots attendus (ex. ceux de l'exercice en cours), pour aider la reconnaissance.
    """
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Audio manquant.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio trop gros.")

    model = get_model()
    started = time.perf_counter()
    try:
        segments, info = model.transcribe(
            io.BytesIO(data),
            language="fr",
            beam_size=BEAM_SIZE,
            vad_filter=True,
            condition_on_previous_text=False,
            initial_prompt=hint,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
    except Exception as error:  # audio illisible, format inconnu…
        raise HTTPException(status_code=422, detail="Audio illisible.") from error
    processing_ms = (time.perf_counter() - started) * 1000

    return {
        "text": text,
        "language": info.language,
        "audio_seconds": round(info.duration, 2),
        "processing_ms": round(processing_ms),
        "model": MODEL_NAME,
    }
