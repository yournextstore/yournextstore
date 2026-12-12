#!/usr/bin/env bash
set -euo pipefail
exec bun --no-env-file "$(dirname "$0")/compact-catalog.mjs" "$@"
