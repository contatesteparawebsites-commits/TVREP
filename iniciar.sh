#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

MODE="${1:-desktop}"

if [[ ! -d node_modules ]]; then
  echo "[TV 90] Instalando dependências..."
  npm install
fi

case "$MODE" in
  desktop|prod)
    if [[ ! -f dist/index.html || "${2:-}" == "--build" || -n "$(find src -type f -newer dist/index.html 2>/dev/null | head -n 1)" ]]; then
      echo "[TV 90] Gerando build de produção..."
      npm run build
    fi
    echo "[TV 90] Abrindo app Desktop (Electron)..."
    exec ./node_modules/.bin/electron .
    ;;
  dev)
    echo "[TV 90] Iniciando Vite dev server + Electron..."
    ./node_modules/.bin/vite --port 5173 --strictPort &
    VITE_PID=$!
    cleanup() {
      kill "$VITE_PID" >/dev/null 2>&1 || true
    }
    trap cleanup EXIT INT TERM

    for _ in $(seq 1 40); do
      if curl -s -o /dev/null http://localhost:5173; then
        break
      fi
      sleep 0.25
    done

    ELECTRON_DEV=1 ./node_modules/.bin/electron .
    ;;
  web)
    echo "[TV 90] Iniciando modo Web em http://localhost:5173 ..."
    exec npm run dev
    ;;
  *)
    echo "Uso: $0 [desktop|dev|web] [--build]"
    exit 1
    ;;
esac
