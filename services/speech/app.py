"""Service « speech » de Mon Prof : reconnaissance vocale avec faster-whisper.

Aucun audio ni texte n'est conservé ou journalisé (données d'enfants).
La voix de secours (Pocket TTS) s'ajoutera ici en phase 6.
"""

from __future__ import annotations

import io
import os
import threading
import time
from contextlib import asynccontextmanager
from typing import Annotated

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from faster_whisper import WhisperModel

# Modèle chargé au démarrage, et modèles que l'admin peut choisir dans ses réglages.
DEFAULT_MODEL = os.environ.get("WHISPER_MODEL", "large-v3-turbo")
ALLOWED_MODELS = [
    m.strip()
    for m in os.environ.get("WHISPER_ALLOWED_MODELS", "small,medium,large-v3-turbo").split(",")
    if m.strip()
]
if DEFAULT_MODEL not in ALLOWED_MODELS:
    ALLOWED_MODELS.append(DEFAULT_MODEL)
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE_TYPE", "int8")
CPU_THREADS = int(os.environ.get("WHISPER_CPU_THREADS", "0"))  # 0 = automatique
BEAM_SIZE = int(os.environ.get("WHISPER_BEAM_SIZE", "1"))
MAX_AUDIO_BYTES = 5 * 1024 * 1024
MAX_HINT_CHARS = 500

_models: dict[str, WhisperModel] = {}
_load_lock = threading.Lock()
_ready = False


def get_model(name: str) -> WhisperModel:
    """Rend le modèle demandé ; le charge (une seule fois) au premier usage."""
    model = _models.get(name)
    if model is not None:
        return model
    with _load_lock:
        model = _models.get(name)
        if model is None:
            model = WhisperModel(
                name, device="cpu", compute_type=COMPUTE_TYPE, cpu_threads=CPU_THREADS
            )
            # Réchauffement : la première vraie requête ne paie pas l'initialisation.
            segments, _info = model.transcribe(
                np.zeros(16_000, dtype=np.float32), language="fr", beam_size=1
            )
            list(segments)
            _models[name] = model
    return model


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _ready
    get_model(DEFAULT_MODEL)
    _ready = True
    yield


app = FastAPI(title="Mon Prof speech", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok" if _ready else "loading",
        "default_model": DEFAULT_MODEL,
        "allowed_models": ALLOWED_MODELS,
        "loaded_models": sorted(_models),
    }


@app.post("/transcribe")
def transcribe(
    audio: Annotated[UploadFile, File()],
    hint: Annotated[str | None, Form(max_length=MAX_HINT_CHARS)] = None,
    model: Annotated[str | None, Form(max_length=64)] = None,
) -> dict[str, object]:
    """Transcrit un court énoncé en français.

    `hint` : contexte ou mots attendus (ex. la question du prof), pour aider la reconnaissance.
    `model` : un des modèles permis (réglage de l'admin) ; sinon le modèle par défaut.
    """
    name = model or DEFAULT_MODEL
    if name not in ALLOWED_MODELS:
        raise HTTPException(status_code=400, detail=f"Modèle non permis : {name}")
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Audio manquant.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio trop gros.")

    whisper = get_model(name)
    started = time.perf_counter()
    try:
        segments, info = whisper.transcribe(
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
        "model": name,
    }
