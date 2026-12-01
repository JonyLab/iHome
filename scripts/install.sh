#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <home-assistant-config-dir>" >&2
  exit 1
fi

HA_CONFIG="${1%/}"
if [[ ! -d "$HA_CONFIG" ]]; then
  echo "Error: Home Assistant config directory not found: $HA_CONFIG" >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_COMPONENTS="$HA_CONFIG/custom_components"
TARGET_THEMES="$HA_CONFIG/themes"

mkdir -p "$TARGET_COMPONENTS" "$TARGET_THEMES"

for comp in ihome itherm iair; do
  SRC="$REPO_ROOT/custom_components/$comp"
  DST="$TARGET_COMPONENTS/$comp"
  echo "Installing $comp -> $DST"
  rm -rf "$DST"
  mkdir -p "$DST"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --exclude '__pycache__' --exclude '*.pyc' --exclude '.DS_Store' "$SRC/" "$DST/"
  else
    cp -R "$SRC/." "$DST/"
    find "$DST" \( -name "__pycache__" -o -name ".DS_Store" -o -name "*.pyc" \) -exec rm -rf {} + 2>/dev/null || true
  fi
done

cp "$REPO_ROOT/themes/itherm_bento.yaml" "$TARGET_THEMES/itherm_bento.yaml"

echo "Done! Restart Home Assistant, then add iHome, iTherm, and iAir under Settings -> Devices & Services."
