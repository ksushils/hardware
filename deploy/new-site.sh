#!/usr/bin/env bash
# Checks that this server is ready for ANOTHER marketplace and prints the exact command to launch it.
# Usage: SITE=homeware DOMAIN=shop.example.com [SEED_PACK=empty] [PORT=3101] bash deploy/new-site.sh [--run]
set -uo pipefail
SITE="${SITE:-}"; DOMAIN="${DOMAIN:-}"; SEED_PACK="${SEED_PACK:-empty}"
ok=1
pass() { printf "  \033[32m✓\033[0m %s\n" "$*"; }
fail() { printf "  \033[31m✗\033[0m %s\n" "$*"; ok=0; }
warn() { printf "  \033[33m!\033[0m %s\n" "$*"; }

echo "Checking a new marketplace: SITE=${SITE:-?} DOMAIN=${DOMAIN:-?} SEED_PACK=$SEED_PACK"
[[ "$SITE" =~ ^[a-z0-9][a-z0-9-]{1,30}$ ]] && pass "site name '$SITE' is valid" || fail "SITE must be a short lowercase name (letters, digits, hyphens)"
[ -n "$SITE" ] && { [ -e "/var/www/$SITE" ] && fail "/var/www/$SITE already exists (that site is installed: update it with deploy.sh instead)" || pass "/var/www/$SITE is free"; }
[ -n "$SITE" ] && { [ -e "/etc/nginx/sites-available/$SITE" ] && fail "nginx site '$SITE' already exists" || pass "nginx site name is free"; }
case "$SEED_PACK" in empty|general|electronics) pass "starter pack '$SEED_PACK' exists";; *) fail "unknown SEED_PACK '$SEED_PACK' (empty | general | electronics)";; esac
[ "$SEED_PACK" != "empty" ] && warn "'$SEED_PACK' loads DEMO data and demo accounts. Use SEED_PACK=empty for a real store."

if [ -z "$DOMAIN" ]; then fail "set DOMAIN (the marketplace's public domain)"
else
  domain_ip="$(getent hosts "$DOMAIN" | awk '{print $1}' | head -1)"
  my_ip="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
  if [ -z "$domain_ip" ]; then fail "DNS: $DOMAIN does not resolve yet (add an A record pointing to this server)"
  elif [ -n "$my_ip" ] && [ "$domain_ip" != "$my_ip" ]; then warn "DNS: $DOMAIN → $domain_ip, but this server looks like $my_ip (HTTPS setup will fail until they match)"
  else pass "DNS: $DOMAIN → $domain_ip"; fi
fi

if [ -n "${PORT:-}" ]; then
  if command -v ss >/dev/null && ss -ltn | awk '{print $4}' | grep -qE "[:.]$PORT\$"; then fail "port $PORT is in use"; else pass "port $PORT is free"; fi
else pass "port: deploy.sh will pick the first free port from 3100"; fi
command -v nginx >/dev/null && pass "nginx installed" || warn "nginx not installed (sudo apt-get install -y nginx)"
command -v certbot >/dev/null && pass "certbot installed" || warn "certbot not installed (sudo apt-get install -y certbot python3-certbot-nginx)"
git ls-remote "${REPO:-git@github.com:ksushils/hardware.git}" "${BRANCH:-marketplace-core}" >/dev/null 2>&1 && pass "GitHub access to the code works" || fail "this server can't read the repository (add a deploy key or set REPO=https://<token>@github.com/...)"
echo "Other marketplaces on this server:"; ls -d /var/www/*-data 2>/dev/null | sed 's#/var/www/##; s#-data$##; s#^#  - #' || echo "  (none)"

CMD="SITE=$SITE DOMAIN=$DOMAIN SEED_PACK=$SEED_PACK${PORT:+ PORT=$PORT} bash deploy.sh"
echo
if [ "$ok" = 1 ]; then
  echo "Ready. Launch it with:"; echo "  $CMD"
  if [ "${1:-}" = "--run" ]; then
    tmp="$(mktemp)"; cp "$(dirname "$0")/deploy.sh" "$tmp"
    SITE="$SITE" DOMAIN="$DOMAIN" SEED_PACK="$SEED_PACK" ${PORT:+PORT="$PORT"} bash "$tmp"
  fi
else
  echo "Fix the ✗ items above, then run:"; echo "  $CMD"; exit 1
fi
