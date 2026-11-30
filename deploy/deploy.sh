#!/usr/bin/env bash
# Install or update ONE marketplace on a Linux VPS (Ubuntu/Debian). Several marketplaces can share a server:
# each gets its own folder, database, uploads, port, PM2 process, nginx site and cron line, all named after SITE.
#
# First install:  SITE=homeware DOMAIN=shop.example.com SEED_PACK=empty bash deploy.sh
# Update:         SITE=homeware bash /var/www/homeware/deploy/deploy.sh
#
# Required:  SITE        short lowercase name, e.g. techrevive, homeware (letters, digits, hyphens)
# Optional:  DOMAIN      public domain (first install: creates the nginx site + HTTPS)
#            PORT        local port; default: the one recorded for this site, else the first free port from 3100
#            SEED_PACK   starter pack on first install: empty (default) | general | electronics
#            BRANCH      git branch to deploy (default: marketplace-core)
#            REPO        git repository (default: git@github.com:ksushils/hardware.git)
#            SEED=1      re-run the seed on an existing site (refused if it has orders; see prisma/seed.ts)
set -euo pipefail

SITE="${SITE:-}"
if ! [[ "$SITE" =~ ^[a-z0-9][a-z0-9-]{1,30}$ ]]; then
  echo "Set SITE to a short lowercase name, e.g. SITE=homeware bash deploy.sh" >&2
  exit 1
fi
APP_DIR="${APP_DIR:-/var/www/$SITE}"
DATA_DIR="${DATA_DIR:-/var/www/$SITE-data}"
BRANCH="${BRANCH:-marketplace-core}"
REPO="${REPO:-git@github.com:ksushils/hardware.git}"
DOMAIN="${DOMAIN:-}"
SEED_PACK="${SEED_PACK:-empty}"

say() { printf "\n\033[1;32m==> [%s] %s\033[0m\n" "$SITE" "$*"; }

# Port: keep the one recorded for this site; otherwise use $PORT or the first free port from 3100
port_taken() {
  local p="$1"
  if command -v ss >/dev/null && ss -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$p\$"; then return 0; fi
  # also skip ports recorded by other sites on this server, even if they are stopped right now
  grep -hs "^PORT=" /var/www/*-data/.env 2>/dev/null | grep -q "^PORT=\"\?$p\"\?\$"
}
if [ -f "$DATA_DIR/.env" ] && grep -q '^PORT=' "$DATA_DIR/.env"; then
  PORT="$(grep '^PORT=' "$DATA_DIR/.env" | head -1 | cut -d= -f2 | tr -d '"')"
elif [ -z "${PORT:-}" ]; then
  PORT=3100
  while port_taken "$PORT"; do PORT=$((PORT + 1)); done
fi

# 1. Node 22 + PM2 (left alone if already installed)
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  say "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
command -v pm2 >/dev/null || { say "Installing PM2"; sudo npm i -g pm2; }

# 2. Code (the same codebase for every marketplace; never edit it per site)
if [ ! -d "$APP_DIR/.git" ]; then
  say "Cloning $REPO ($BRANCH) into $APP_DIR"
  sudo mkdir -p "$APP_DIR" && sudo chown "$USER" "$APP_DIR"
  git clone --branch "$BRANCH" "$REPO" "$APP_DIR"
else
  say "Updating code ($BRANCH)"
  git -C "$APP_DIR" fetch origin "$BRANCH" && git -C "$APP_DIR" checkout "$BRANCH" && git -C "$APP_DIR" reset --hard "origin/$BRANCH"
fi
cd "$APP_DIR"

# 3. Persistent data (database, uploads, private files, .env) lives outside the code folder, so updates never touch it
sudo mkdir -p "$DATA_DIR/uploads" "$DATA_DIR/private" && sudo chown -R "$USER" "$DATA_DIR"
chmod 700 "$DATA_DIR/private"
[ -L public/uploads ] || { rm -rf public/uploads; ln -s "$DATA_DIR/uploads" public/uploads; }

# 4. Environment (created once, then kept; edit it to add Stripe / Resend keys)
FIRST_RUN=0
if [ ! -f "$DATA_DIR/.env" ]; then
  say "Creating $DATA_DIR/.env"
  cat > "$DATA_DIR/.env" <<ENV
SITE="$SITE"
DATABASE_URL="file:$DATA_DIR/prod.db"
AUTH_SECRET="$(openssl rand -hex 32)"
NEXT_PUBLIC_SITE_URL="https://${DOMAIN:-shop.example.com}"
STRIPE_SECRET_KEY=""
STRIPE_WEBHOOK_SECRET=""
DISABLE_DEMO_PAYMENTS=""
RESEND_API_KEY=""
EMAIL_FROM="support@${DOMAIN:-example.com}"
ADMIN_EMAIL="admin@${DOMAIN:-example.com}"
ADMIN_PASSWORD="$(openssl rand -base64 12)"
PORT=$PORT
PRIVATE_DIR="$DATA_DIR/private"
CRON_SECRET="$(openssl rand -hex 24)"
UNPAID_ORDER_MINUTES="60"
ENV
  chmod 600 "$DATA_DIR/.env"
  FIRST_RUN=1
fi
# older installs: add settings introduced later
grep -q '^SITE=' "$DATA_DIR/.env" || echo "SITE=\"$SITE\"" >> "$DATA_DIR/.env"
grep -q '^PORT=' "$DATA_DIR/.env" || echo "PORT=$PORT" >> "$DATA_DIR/.env"
grep -q '^PRIVATE_DIR=' "$DATA_DIR/.env" || echo "PRIVATE_DIR=\"$DATA_DIR/private\"" >> "$DATA_DIR/.env"
grep -q '^CRON_SECRET=' "$DATA_DIR/.env" || echo "CRON_SECRET=\"$(openssl rand -hex 24)\"" >> "$DATA_DIR/.env"
ln -sf "$DATA_DIR/.env" .env
set -a; . ./.env; set +a

# 5. Install, migrate, build
say "Installing dependencies"
npm ci --no-audit --no-fund
npx prisma generate

say "Database migrations"
STATE="$(npx tsx scripts/db-state.ts)"
if [ "$STATE" = "unmanaged" ]; then
  # Database created by the old `prisma db push`: record the baseline as already applied, then continue normally
  say "Baselining existing database (created before versioned migrations)"
  npx prisma migrate resolve --applied 0_init
fi
npx prisma migrate deploy
npx tsx scripts/apply-ledger-triggers.ts

echo "==> Data migrations"
npx tsx scripts/backfill.ts
npx tsx scripts/migrate-private-docs.ts
npx tsx scripts/ledger-backfill.ts || echo "Ledger backfill reported a problem: check Admin → Finance → Reconciliation."
npx tsx scripts/backfill-bank-verified.ts

if [ "$FIRST_RUN" = 1 ] || [ "${SEED:-0}" = 1 ]; then
  say "Seeding starter pack: $SEED_PACK"
  # The seed refuses to run on a store with orders unless SEED_FORCE=1 is set by hand.
  SEED_ALLOW_PRODUCTION=1 SEED_PACK="$SEED_PACK" npx tsx prisma/seed.ts
fi

say "Building"
npx next build

# 6. Run with PM2 (restart on update, start on boot)
say "Starting on 127.0.0.1:$PORT"
SITE="$SITE" PORT="$PORT" pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save
pm2 startup systemd -u "$USER" --hp "$HOME" >/dev/null 2>&1 || true

# 6b. Scheduled jobs (release unpaid card orders, escalate overdue support cases) every 10 minutes, tagged per site
CRON_LINE="*/10 * * * * . $DATA_DIR/.env; curl -fsS -H \"Authorization: Bearer \$CRON_SECRET\" http://127.0.0.1:$PORT/api/cron/orders >/dev/null 2>&1; curl -fsS -H \"Authorization: Bearer \$CRON_SECRET\" http://127.0.0.1:$PORT/api/cron/cases >/dev/null 2>&1 # $SITE"
# Daily at 09:10 UAE (05:10 UTC; adjust if the server clock isn't UTC): seller licence reminders + scheduled payout batch,
# and last month's commission invoices (idempotent: only issues what is missing)
CRON_DAILY="10 5 * * * . $DATA_DIR/.env; curl -fsS -H \"Authorization: Bearer \$CRON_SECRET\" http://127.0.0.1:$PORT/api/cron/sellers >/dev/null 2>&1; curl -fsS -H \"Authorization: Bearer \$CRON_SECRET\" http://127.0.0.1:$PORT/api/cron/invoices >/dev/null 2>&1 # $SITE"
( crontab -l 2>/dev/null | grep -v "# $SITE\$"; echo "$CRON_LINE"; echo "$CRON_DAILY" ) | crontab -

# 7. nginx site (only if nginx exists and this site isn't configured yet)
if [ -n "$DOMAIN" ] && command -v nginx >/dev/null && [ ! -f "/etc/nginx/sites-available/$SITE" ]; then
  say "Adding nginx site for $DOMAIN"
  sed "s/shop.example.com/$DOMAIN/g; s/127.0.0.1:3100/127.0.0.1:$PORT/g" deploy/nginx.conf | sudo tee "/etc/nginx/sites-available/$SITE" >/dev/null
  sudo ln -sf "/etc/nginx/sites-available/$SITE" "/etc/nginx/sites-enabled/$SITE"
  sudo nginx -t && sudo systemctl reload nginx
  if command -v certbot >/dev/null; then
    sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "admin@$DOMAIN" --redirect || echo "Run certbot manually for HTTPS."
  else
    echo "certbot not installed: run 'sudo apt-get install -y certbot python3-certbot-nginx' then 'sudo certbot --nginx -d $DOMAIN'."
  fi
fi

curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" && say "Done. $SITE is up on port $PORT${DOMAIN:+ → https://$DOMAIN}"
if [ "$FIRST_RUN" = 1 ]; then
  echo "Admin login: $ADMIN_EMAIL / $ADMIN_PASSWORD  (also in $DATA_DIR/.env; change it after first login)"
fi
