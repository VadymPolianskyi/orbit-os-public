#!/usr/bin/env bash
# Runs every package's quality gates (tests, typecheck, lint, build) and prints
# a pass/fail matrix. Doesn't start any servers or touch any ports — safe to run
# alongside ./run-all.sh.
#
# Usage: ./test-all.sh            # everything
#        ./test-all.sh hub goals  # only packages whose name contains a filter
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT/.test-logs"
mkdir -p "$LOG_DIR"

# name : directory
PACKAGES=(
  "hub:$ROOT/hub"
  "finance-tracker:$ROOT/finance-tracker"
  "investment-tracker:$ROOT/investment-tracker"
  "fitness-tracker:$ROOT/fitness-tracker"
  "fitness-server:$ROOT/fitness-tracker/server"
  "goals-tracker:$ROOT/goals-tracker"
  "event-scout:$ROOT/event-scout"
  "event-scout-server:$ROOT/event-scout/server"
  "saude:$ROOT/saude"
  "saude-server:$ROOT/saude/server"
  "backup-server:$ROOT/deploy/backup-server"
  "sync-server:$ROOT/sync-server"
  "mcp-server:$ROOT/mcp-server"
  "ai-server:$ROOT/ai-server"
  "drive-backup:$ROOT/drive-backup"
  "login-page:$ROOT/login-page"
)
STEPS=(test typecheck lint build)

matches_filter() {
  [ $# -eq 1 ] && return 0
  local name="$1"; shift
  for f in "$@"; do [[ "$name" == *"$f"* ]] && return 0; done
  return 1
}

has_script() {
  node -e "process.exit(require('$1/package.json').scripts?.['$2'] ? 0 : 1)" 2>/dev/null
}

FAILED=0
ROWS=()
for entry in "${PACKAGES[@]}"; do
  IFS=':' read -r name dir <<< "$entry"
  matches_filter "$name" "$@" || continue
  [ -d "$dir/node_modules" ] || (cd "$dir" && npm install --silent >/dev/null 2>&1)

  row="$(printf '%-20s' "$name")"
  for step in "${STEPS[@]}"; do
    if ! has_script "$dir" "$step"; then
      row+="$(printf '%-11s' 'n/a')"
      continue
    fi
    log="$LOG_DIR/$name.$step.log"
    if (cd "$dir" && npm run --silent "$step" >"$log" 2>&1); then
      row+="$(printf '%-11s' 'pass')"
    else
      row+="$(printf '%-11s' 'FAIL')"
      FAILED=1
    fi
  done
  ROWS+=("$row")
  echo "    done: $name"
done

echo ""
printf '%-20s' "package"; for s in "${STEPS[@]}"; do printf '%-11s' "$s"; done; echo ""
for r in "${ROWS[@]}"; do echo "$r"; done
echo ""
if [ "$FAILED" -ne 0 ]; then
  echo "Some steps failed — see $LOG_DIR/<package>.<step>.log"
  exit 1
fi
echo "All green."
