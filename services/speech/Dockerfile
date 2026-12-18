# The speech service (#149): faster-whisper with the German-tuned large-v3-turbo, on the processor. The model is part of
# the image, so the container needs no network. Run it beside the site with compose.yml: no public port, 3 GB of memory.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY requirements.txt .
# faster-whisper brings huggingface_hub, which downloads the model.
RUN pip install -r requirements.txt

# Apache 2.0, a conversion of primeline's German-tuned whisper-large-v3-turbo for CTranslate2, at the revision that was
# tested: a later push to the repository changes nothing here.
ARG MODEL=jimmymeister/whisper-large-v3-turbo-german-ct2
ARG MODEL_REVISION=cf135709e07f448230f9664393be5fe338d83ab3
RUN python -c "from huggingface_hub import snapshot_download; snapshot_download('${MODEL}', revision='${MODEL_REVISION}', local_dir='/models/whisper')" \
  && rm -rf /root/.cache

COPY app.py .
RUN useradd --system --uid 10001 speech
USER speech

ENV SPEECH_MODEL=/models/whisper SPEECH_THREADS=4 HF_HUB_OFFLINE=1 PORT=8000
EXPOSE 8000
# Answers once the model is loaded, a few seconds after the start.
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"
CMD ["python", "app.py"]
