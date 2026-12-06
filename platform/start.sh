#!/bin/sh
# Container entrypoint (see platform/Dockerfile). Run from the repo root.
set -e
DATA="${DATA_DIR:-/data}"

# Everything the app writes goes on the volume, so it survives redeploys.
mkdir -p "$DATA/forms" "$DATA/socials" "$DATA/store" "$DATA/llm-cache" platform/.data platform/.cache
rm -rf platform/.data/forms platform/.cache/socials
ln -s "$DATA/forms" platform/.data/forms
ln -s "$DATA/socials" platform/.cache/socials
export FIRSTDOLLAR_STORE_DIR="$DATA/store"
export FIRSTDOLLAR_CACHE_DIR="$DATA/llm-cache"

# Model API, private to the container; restarted if it ever exits.
(while true; do python3 -m api.server --host 127.0.0.1 --port 8787 || true; sleep 1; done) &

cd platform
exec node ../node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
