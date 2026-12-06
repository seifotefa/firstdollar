# One container for the live demo: the Next app (public, $PORT) and the model API
# (private, 127.0.0.1:8787). Build context is the repo root:
#   docker build -f platform/Dockerfile .
# On Railway: root directory = repo root, variable RAILWAY_DOCKERFILE_PATH=platform/Dockerfile,
# and a volume mounted at /data (forms, answers and caches live there).
FROM node:24-bookworm-slim

# The model needs Python 3.9+ and numpy (Debian's 1.24 meets model/requirements.txt).
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-numpy \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY platform/package.json platform/
COPY ai/package.json ai/
COPY data/package.json data/
COPY contracts/package.json contracts/
RUN npm ci --no-audit --no-fund

COPY contracts contracts
COPY data data
COPY ai ai
COPY model model
COPY api api
COPY platform platform

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# No claude CLI in here: LLM calls go through the API (set ANTHROPIC_API_KEY on the host).
ENV NODE_ENV=production LLM_BACKEND=api DATA_DIR=/data
EXPOSE 3000
CMD ["sh", "platform/start.sh"]
