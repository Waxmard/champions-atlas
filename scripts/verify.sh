#!/bin/bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
state="$root/.verify"
PORT="${VERIFY_PORT:-5199}"
URL="http://127.0.0.1:$PORT"
DEV_PID=""

die() {
  echo "$*" >&2
  exit 1
}

load_state() {
  [[ -f "$state/state.env" ]] || return 1
  # shellcheck source=/dev/null
  source "$state/state.env"
}

healthy() {
  [[ -n "$DEV_PID" ]] && kill -0 "$DEV_PID" 2>/dev/null && curl -sf "$URL/" >/dev/null
}

cmd_up() {
  if load_state; then
    healthy || die 'Verify server is not healthy: run make verify-down, then make verify-up (log: .verify/dev.log)'
    echo "URL=$URL"
    return
  fi
  if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null; then
    die "Port $PORT is in use: stop that process or set VERIFY_PORT"
  fi
  mkdir -p "$state/evidence"
  cd "$root"
  npm run --silent predev
  nohup node node_modules/vite/bin/vite.js dev --host 127.0.0.1 --port "$PORT" --strictPort \
    </dev/null >"$state/dev.log" 2>&1 &
  DEV_PID=$!
  printf 'PORT=%q\nURL=%q\nDEV_PID=%q\n' "$PORT" "$URL" "$DEV_PID" >"$state/state.env"
  local end=$((SECONDS + 60))
  until healthy; do
    if ! kill -0 "$DEV_PID" 2>/dev/null || ((SECONDS >= end)); then
      tail -n 30 "$state/dev.log" >&2
      cmd_down
      die 'Dev server did not start within 60s; see .verify/dev.log'
    fi
    sleep 1
  done
  echo "URL=$URL"
  echo "Evidence: $state/evidence"
}

cmd_down() {
  load_state || true
  if [[ -n "$DEV_PID" ]] && kill -0 "$DEV_PID" 2>/dev/null; then
    pkill -TERM -P "$DEV_PID" 2>/dev/null || true
    kill "$DEV_PID" 2>/dev/null || true
    local end=$((SECONDS + 10))
    while kill -0 "$DEV_PID" 2>/dev/null && ((SECONDS < end)); do sleep 1; done
  fi
  rm -f "$state/state.env"
  local holder
  holder=$(lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)
  [[ -z "$holder" ]] || echo "warning: port $PORT still held by pid $holder" >&2
}

cmd="cmd_${1:-}"
declare -F "$cmd" >/dev/null || die 'Usage: scripts/verify.sh up|down'
"$cmd"
