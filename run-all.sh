#!/usr/bin/env bash
# Stops any previously running instance of these apps (by port, so it cleans up
# no matter how they were started before — this script, a raw npm command, or
# Claude's own preview tool) and starts all fourteen services (seven frontends + seven
# Express servers) fresh in the background.
#
# Usage: ./run-all.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT/.run-logs"
PID_FILE="$ROOT/.run-pids"
mkdir -p "$LOG_DIR"

# name : port : directory : command
SERVICES=(
  # First: the four localStorage apps load their data from it on boot (dev = Vadym).
  "sync-server:8749:$ROOT/sync-server:PORT=8749 npm run dev"
  # The ChatGPT connector (dev: http://localhost:8751/mcp, signs in as Vadym).
  "mcp-server:8751:$ROOT/mcp-server:PORT=8751 npm run dev"
  # OpenAI for the apps' AI buttons (needs OPENAI_API_KEY in ai-server/.env; fine without).
  "ai-server:8752:$ROOT/ai-server:PORT=8752 npm run dev"
  # Google Drive backups (needs GOOGLE_CLIENT_ID in drive-backup/.env; fine without).
  "drive-backup:8753:$ROOT/drive-backup:PORT=8753 npm run dev"
  "goals-tracker:5179:$ROOT/goals-tracker:PORT=5179 npm run dev"
  "finance-tracker:5174:$ROOT/finance-tracker:PORT=5174 npm run dev"
  "investment-tracker:5177:$ROOT/investment-tracker:PORT=5177 npm run dev"
  "event-scout-api:8745:$ROOT/event-scout/server:PORT=8745 npm start"
  "event-scout:5175:$ROOT/event-scout:PORT=5175 BACKEND_PORT=8745 npm run dev"
  "hub:5176:$ROOT/hub:PORT=5176 npm run dev"
  "fitness-tracker-sync:8747:$ROOT/fitness-tracker/server:PORT=8747 npm start"
  "fitness-tracker:5178:$ROOT/fitness-tracker:PORT=5178 npm run dev"
  "saude-api:8748:$ROOT/saude/server:PORT=8748 npm start"
  "saude:5180:$ROOT/saude:PORT=5180 npm run dev"
)

echo "==> Stopping any previous instances..."
for entry in "${SERVICES[@]}"; do
  IFS=':' read -r name port dir cmd <<< "$entry"
  pids=$(lsof -ti tcp:"$port" -sTCP:LISTEN 2>/dev/null || true)
  if [ -n "$pids" ]; then
    echo "    killing $name on port $port (pid $pids)"
    kill -9 $pids 2>/dev/null || true
  fi
done
rm -f "$PID_FILE"
sleep 1

echo ""
echo "==> Starting services..."
> "$PID_FILE"
for entry in "${SERVICES[@]}"; do
  IFS=':' read -r name port dir cmd <<< "$entry"

  if [ ! -d "$dir/node_modules" ]; then
    echo "    installing dependencies for $name (first run)..."
    (cd "$dir" && npm install) >> "$LOG_DIR/$name.log" 2>&1
  fi

  echo "    $name → http://localhost:$port  (log: .run-logs/$name.log)"
  (cd "$dir" && exec nohup bash -c "$cmd") < /dev/null > "$LOG_DIR/$name.log" 2>&1 &
  disown
  echo $! >> "$PID_FILE"
done

echo ""
echo "==> Waiting for services to come up..."

all_ok=true
for entry in "${SERVICES[@]}"; do
  IFS=':' read -r name port dir cmd <<< "$entry"
  up=false
  for _ in $(seq 1 15); do
    if curl -s -o /dev/null --max-time 1 "http://localhost:$port"; then
      up=true
      break
    fi
    sleep 1
  done
  if $up; then
    echo "    ✓ $name is up"
  else
    echo "    ✗ $name did not respond after 15s — check .run-logs/$name.log"
    all_ok=false
  fi
done

echo ""
if $all_ok; then
  echo "All set. Open Orbit (all apps together): http://localhost:5176"
else
  echo "Some services aren't responding yet — they may just need a few more seconds,"
  echo "or check the log files above for the actual error."
fi
