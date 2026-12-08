# Monster Fit backend (FastAPI). Built by compose.yaml.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src ./src

# Data lives in a volume: database, Google token and logs survive rebuilds.
ENV MONSTERFIT_DB_PATH=/data/monsterfit.db \
    GOOGLE_TOKEN_FILE=/data/token_google_fit.json \
    MONSTERFIT_LOG_DIR=/data/logs

RUN useradd --create-home --uid 1000 app && mkdir -p /data && chown app /data
USER app

EXPOSE 8001
HEALTHCHECK --interval=60s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8001/health')"
CMD ["uvicorn", "src.api_server.main:app", "--host", "0.0.0.0", "--port", "8001"]
