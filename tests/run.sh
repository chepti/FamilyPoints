#!/usr/bin/env bash
# מריץ את בדיקות הדפדפן מול שרת PHP מקומי עם הגדרה זמנית (נמחקת בסיום). שימוש: tests/run.sh [unit|screens|flow|parent-mode]...
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-8766}"
TMP="$(mktemp -d)"
CFG="$ROOT/api/config.php"
[ -e "$CFG" ] && { echo "api/config.php כבר קיים. מסרבים לדרוס אותו"; exit 2; }
fresh() { printf '<?php return ["key" => "test-family-key-123456", "data_dir" => "%s/data-%s"];\n' "$TMP" "$RANDOM$RANDOM" > "$CFG"; }
cleanup() { rm -f "$CFG"; [ -n "${PID:-}" ] && kill "$PID" 2>/dev/null; }
trap cleanup EXIT
fresh
php -S "localhost:$PORT" -t "$ROOT" >"$TMP/php.log" 2>&1 & PID=$!
sleep 1
export BASE="http://localhost:$PORT/"
SUITES=("$@"); [ ${#SUITES[@]} -eq 0 ] && SUITES=(unit screens parent-mode lock flow)
FAIL=0
for s in "${SUITES[@]}"; do
  fresh   # תיקיית נתונים חדשה לכל סדרה, בלי למחוק כלום
  printf '%-14s' "$s"
  if out="$(node "$ROOT/tests/$s.js" 2>&1)"; then echo "$(echo "$out" | tail -1)"; else echo "FAILED"; echo "$out" | grep -v agent-proxy | tail -8; FAIL=1; fi
done
exit $FAIL
