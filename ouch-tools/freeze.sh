#!/usr/bin/env bash
# Fingerprint the original OUCH! web game, so "the original was not touched"
# is a checkable fact rather than a promise.
#
#   ./ouch-tools/freeze.sh          write ouch-tools/freeze-manifest.sha256
#   ./ouch-tools/freeze.sh verify   check the game against that manifest
#
# The port never writes to any of these paths.
set -euo pipefail
cd "$(dirname "$0")/.."

TARGETS=(src test public docs deploy index.html style.css package.json package-lock.json vite.config.js site.manifest.json)
MANIFEST="ouch-tools/freeze-manifest.sha256"

collect() {
  find "${TARGETS[@]}" -type f -not -name '*.log' -print0 2>/dev/null | sort -z | xargs -0 sha256sum
}

if [ "${1:-write}" = "verify" ]; then
  if [ ! -f "$MANIFEST" ]; then
    echo "no manifest yet: run ./ouch-tools/freeze.sh first" >&2
    exit 2
  fi
  if collect | sha256sum -c --quiet -; then
    echo "OK: the original game matches the frozen manifest ($(wc -l < "$MANIFEST") files)"
  else
    echo "CHANGED: the original game differs from the frozen manifest" >&2
    exit 1
  fi
elif [ "${1:-write}" = "write" ]; then
  collect > "$MANIFEST"
  echo "froze $(wc -l < "$MANIFEST") files into $MANIFEST"
else
  echo "usage: $0 [write|verify]" >&2
  exit 2
fi
