#!/usr/bin/env bash
set -euo pipefail

# Updates the Checkout UI Extension backend URL before deployment.
#
# Usage:
#   ./scripts/set-checkout-api-base.sh https://loyalty.example.com

APP_URL="${1:-}"
EXTENSION_FILE="extensions/prism-loyalty-checkout/Extension.jsx"

if [[ -z "$APP_URL" ]]; then
  echo "ERROR: App URL is required."
  echo "Usage: $0 https://loyalty.example.com"
  exit 1
fi

if [[ ! "$APP_URL" =~ ^https:// ]]; then
  echo "ERROR: App URL must start with https://"
  exit 1
fi

if [[ ! -f "$EXTENSION_FILE" ]]; then
  echo "ERROR: Cannot find $EXTENSION_FILE"
  exit 1
fi

node -e '
const fs = require("fs");
const file = process.argv[1];
const appUrl = process.argv[2].replace(/\/$/, "");
const source = fs.readFileSync(file, "utf8");
const next = source.replace(
  /const CHECKOUT_API_BASE_URL = '\''[^'\'']*'\'';/,
  `const CHECKOUT_API_BASE_URL = '\''${appUrl}'\'';`
);
if (source === next) {
  console.error("ERROR: CHECKOUT_API_BASE_URL declaration was not found.");
  process.exit(1);
}
fs.writeFileSync(file, next);
' "$EXTENSION_FILE" "$APP_URL"

echo "Updated CHECKOUT_API_BASE_URL to $APP_URL"
