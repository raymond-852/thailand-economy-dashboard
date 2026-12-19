#!/usr/bin/env bash
set -euo pipefail

# One-command Local MacBook ETL runner for Thailand Economy Dashboard.
# Usage:
#   ./scripts/run_local_etl.sh           # Run ETL locally (no git push)
#   ./scripts/run_local_etl.sh --push    # Run ETL locally, commit updated data, and push to GitHub

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Running Thailand Economy Local ETL in: $ROOT_DIR"

if [[ -f ".env" ]]; then
  echo "==> Loaded local .env configuration"
fi

# Sync with remote if configured and working tree is clean on tracked files
if git rev-parse --is-inside-work-tree >/dev/null 2>&1 && git remote get-url origin >/dev/null 2>&1; then
  if [[ "${1:-}" == "--push" ]]; then
    echo "==> Pulling latest changes from origin..."
    git pull --rebase origin "$(git branch --show-current)" || true
  fi
fi

python3 etl/run_etl.py --mode local

echo "==> ETL summary:"
python3 -c "
import json
with open('public/data/etl_status.json') as f:
    s = json.load(f)
print(f\"  Generated:   {s['generatedAt']}\")
print(f\"  Series:      {s['seriesCount']} active\")
print(f\"  BOT API:     {'Enabled' if s['botApiEnabled'] else 'Not set (optional)'}\")
print(f\"  New updates: {len(s['newDataUpdates'])}\")
print(f\"  Failures:    {len(s['failedSources'])}\")
"

if [[ "${1:-}" == "--push" ]]; then
  if git diff --quiet public/data/ data/local_drop/ && [[ -z "$(git ls-files --others --exclude-standard public/data/ data/local_drop/)" ]]; then
    echo "==> No data changes detected; skipping commit and push."
  else
    git add public/data/ data/local_drop/
    git commit -m "chore(data): local MacBook ETL refresh ($(date +%Y-%m-%d))"
    git push origin "$(git branch --show-current)"
    echo "==> Pushed fresh data! GitHub Pages will rebuild automatically."
  fi
else
  echo ""
  echo "Tip: Run './scripts/run_local_etl.sh --push' to commit & push updated data to GitHub."
fi
