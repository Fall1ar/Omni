# Обёртка для хостингов, которым нужен Dockerfile в корне репозитория
# (Hugging Face Spaces и подобные). Сборка образа описана в hub/Dockerfile —
# при изменении правил сборки правь оба файла.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

WORKDIR /app
COPY hub/pyproject.toml hub/alembic.ini hub/manifest.schema.json ./
COPY hub/app ./app
COPY hub/alembic ./alembic
# Посадочная страница — чтобы по одному домену отдавались и витрина, и API.
COPY site/index.html ./site/index.html
RUN pip install --no-cache-dir . \
    && adduser --disabled-password --gecos "" --uid 10001 appuser

USER appuser
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "from urllib.request import urlopen; urlopen('http://127.0.0.1:${PORT:-8000}/health', timeout=2)"
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
