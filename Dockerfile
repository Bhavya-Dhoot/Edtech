# Website: static files, built once.
FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
# Render passes the service's variables as build arguments. Only this public one is used here.
ARG NEXT_PUBLIC_VIDEO_URL=""
ENV NEXT_PUBLIC_VIDEO_URL=$NEXT_PUBLIC_VIDEO_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Game server, which also serves the website.
FROM python:3.13-slim
WORKDIR /srv
COPY server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server/app ./app
COPY --from=web /web/out ./site
ENV SITE_DIR=/srv/site PYTHONUNBUFFERED=1 PORT=8000
RUN useradd --no-create-home app
USER app
# One worker only: rooms live in this process's memory.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --workers 1"]
