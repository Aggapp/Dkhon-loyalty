#!/usr/bin/env bash
set -euo pipefail

# Docker production bootstrap for the Prism Loyalty Shopify app on Ubuntu EC2.
#
# Usage:
#   sudo APP_DOMAIN=loyalty.example.com APP_DIR=/var/www/prism-loyalty ./scripts/setup-ec2-docker.sh
#
# Assumptions:
# - Ubuntu 22.04/24.04 EC2.
# - Your app code has already been uploaded/cloned to APP_DIR.
# - DNS A record for APP_DOMAIN points to this EC2 instance.
# - You created APP_DIR/.env or APP_DIR/.env.production from
#   .env.production.example before starting.

APP_DOMAIN="${APP_DOMAIN:-}"
APP_DIR="${APP_DIR:-/var/www/prism-loyalty}"
ENABLE_SSL="${ENABLE_SSL:-true}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-}"
APP_USER="${APP_USER:-ubuntu}"
APP_ENV_FILE="${APP_ENV_FILE:-.env}"

if [[ -z "$APP_DOMAIN" ]]; then
  echo "ERROR: APP_DOMAIN is required. Example:"
  echo "  sudo APP_DOMAIN=loyalty.example.com ./scripts/setup-ec2-docker.sh"
  exit 1
fi

if [[ ! -d "$APP_DIR" ]]; then
  echo "ERROR: APP_DIR does not exist: $APP_DIR"
  echo "Upload or clone the app code there first."
  exit 1
fi

if [[ ! -f "$APP_DIR/$APP_ENV_FILE" ]]; then
  echo "ERROR: $APP_DIR/$APP_ENV_FILE does not exist."
  echo "Create it from .env.production.example and fill production secrets first."
  exit 1
fi

echo "==> Installing Docker, Compose plugin, Nginx, and Certbot tooling"
apt-get update
apt-get install -y ca-certificates curl gnupg nginx git

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

systemctl enable --now docker
usermod -aG docker "$APP_USER" || true

echo "==> Preparing app directory"
chown -R "$APP_USER":"$APP_USER" "$APP_DIR"

echo "==> Building and starting Docker Compose app"
sudo -u "$APP_USER" bash -lc "cd '$APP_DIR' && APP_ENV_FILE='$APP_ENV_FILE' docker compose up -d --build"

echo "==> Configuring Nginx reverse proxy"
cat > "/etc/nginx/sites-available/prism-loyalty" <<EOF
server {
  listen 80;
  listen [::]:80;
  server_name $APP_DOMAIN;

  client_max_body_size 10m;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
  }
}
EOF

ln -sf /etc/nginx/sites-available/prism-loyalty /etc/nginx/sites-enabled/prism-loyalty
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

if [[ "$ENABLE_SSL" == "true" ]]; then
  echo "==> Installing Certbot and requesting SSL certificate"
  apt-get install -y certbot python3-certbot-nginx
  if [[ -n "$CERTBOT_EMAIL" ]]; then
    certbot --nginx -d "$APP_DOMAIN" --non-interactive --agree-tos -m "$CERTBOT_EMAIL" --redirect
  else
    certbot --nginx -d "$APP_DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect
  fi
fi

echo "==> Done"
echo "App URL: https://$APP_DOMAIN"
echo
echo "Next steps:"
echo "1. Update Shopify app URLs, app proxy, and webhooks to https://$APP_DOMAIN."
echo "2. Run ./scripts/set-checkout-api-base.sh https://$APP_DOMAIN before Shopify extension deploy."
echo "3. Deploy Shopify extensions with npm run deploy from local/CI."
echo "4. Test cart redemption, checkout redemption, and paid-order webhook finalization."
