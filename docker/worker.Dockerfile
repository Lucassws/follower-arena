# Worker do Follower Arena para servidor (VPS): partidas, vídeos e fila.
#   docker compose up -d --build
FROM node:22-bookworm-slim

# Chromium (grava o jogo), FFmpeg (monta o MP4) e fontes para os textos do vídeo
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium ffmpeg fonts-noto-core fonts-dejavu-core ca-certificates tzdata \
  && rm -rf /var/lib/apt/lists/*

ENV CHROME_PATH=/usr/bin/chromium \
    CHROME_NO_SANDBOX=1

WORKDIR /app

# Dependências primeiro (camada reaproveitada enquanto o package-lock não muda)
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/game/package.json apps/game/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/game-engine/package.json packages/game-engine/
COPY packages/database/package.json packages/database/
COPY packages/instagram/package.json packages/instagram/
RUN npm ci --include-workspace-root \
      --workspace @follower-arena/worker --workspace @follower-arena/game \
      --workspace @follower-arena/game-engine --workspace @follower-arena/shared --workspace @follower-arena/database

COPY . .
RUN npm run game:build && chown -R node:node /app \
 && mkdir -p /cache/avatars && chown node:node /cache/avatars

USER node
CMD ["npm", "run", "start", "-w", "@follower-arena/worker"]
