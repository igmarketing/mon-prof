# Service speech de Mon Prof : Whisper (reconnaissance vocale), sur processeur.
# Construction (contexte = services/speech) :
#   docker build -f docker/speech.Dockerfile -t mon-prof-speech services/speech
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models \
    WHISPER_MODEL=large-v3-turbo \
    WHISPER_ALLOWED_MODELS=small,medium,large-v3-turbo \
    WHISPER_COMPUTE_TYPE=int8

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py bench.py ./

# Les modèles Whisper sont téléchargés au premier démarrage dans /models (volume).
RUN useradd --create-home speech && mkdir -p /models && chown speech /models
USER speech

EXPOSE 8100
HEALTHCHECK --interval=30s --timeout=5s --start-period=300s \
  CMD python -c "import urllib.request,json,sys; sys.exit(0 if json.load(urllib.request.urlopen('http://127.0.0.1:8100/health'))['status']=='ok' else 1)"
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8100", "--no-access-log"]
