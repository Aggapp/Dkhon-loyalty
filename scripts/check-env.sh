#!/usr/bin/env bash
set -euo pipefail

# Validates the environment file shape without printing secret values.
#
# Usage:
#   ./scripts/check-env.sh local
#   ./scripts/check-env.sh docker .env.production

MODE="${1:-local}"
ENV_FILE="${2:-.env}"

if [[ "$MODE" != "local" && "$MODE" != "docker" ]]; then
  echo "ERROR: mode must be 'local' or 'docker'."
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: env file not found: $ENV_FILE"
  exit 1
fi

get_value() {
  local key="$1"
  grep -E "^${key}=" "$ENV_FILE" | tail -n 1 | sed "s/^${key}=//"
}

require_key() {
  local key="$1"
  local value
  value="$(get_value "$key" || true)"
  if [[ -z "${value// }" ]]; then
    echo "missing: $key"
    return 1
  fi
  echo "set: $key"
  return 0
}

OPTIONAL_LOCAL_SHOPIFY_KEYS=(
  SHOPIFY_APP_URL
  SHOPIFY_API_KEY
  SHOPIFY_API_SECRET
  SCOPES
)

REQUIRED_COMMON_KEYS=(
  PRISM_BASE_URL
  PRISM_USERNAME
  PRISM_PASSWORD
  PRISM_WS
  PRISM_FULFILL_STORE_SID
  DATABASE_URL
)

REQUIRED_DOCKER_KEYS=(
  SHOPIFY_APP_URL
  SHOPIFY_API_KEY
  SHOPIFY_API_SECRET
  SCOPES
)

echo "Checking $ENV_FILE for $MODE..."
missing=0

for key in "${REQUIRED_COMMON_KEYS[@]}"; do
  require_key "$key" || missing=1
done

if [[ "$MODE" == "docker" ]]; then
  for key in "${REQUIRED_DOCKER_KEYS[@]}"; do
    require_key "$key" || missing=1
  done

  database_url="$(get_value DATABASE_URL || true)"
  if [[ "$database_url" == "file:./dev.sqlite" ]]; then
    echo "warning: DATABASE_URL=file:./dev.sqlite is local-only; use file:/data/prod.sqlite for Docker."
    missing=1
  fi
  if [[ "$database_url" == file:/app/* ]]; then
    echo "warning: DATABASE_URL=$database_url is inside the container; use file:/data/prod.sqlite for Docker persistence."
    missing=1
  fi
else
  for key in "${OPTIONAL_LOCAL_SHOPIFY_KEYS[@]}"; do
    value="$(get_value "$key" || true)"
    if [[ -z "${value// }" ]]; then
      echo "optional for Shopify CLI dev: $key"
    else
      echo "set: $key"
    fi
  done
fi

if [[ "$missing" -ne 0 ]]; then
  echo "Env check failed."
  exit 1
fi

echo "Env check passed."
