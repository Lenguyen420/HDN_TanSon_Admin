#!/usr/bin/env bash
set -euo pipefail

admin_dir=/var/www/HDN_TanSon_Admin
backend_dir=/var/www/HDN_TanSon_BE

# Keep builds and service restarts from overlapping on this host.
exec 9>/run/lock/tanson-deploy.lock
flock 9

update_checkout() {
  local checkout=$1
  local lock_hash
  local marker="$checkout/node_modules/.tanson-package-lock.sha256"

  if [[ $(git -C "$checkout" branch --show-current) != main ]]; then
    printf 'Expected branch main in %s\n' "$checkout" >&2
    return 1
  fi
  git -C "$checkout" pull --ff-only origin main

  lock_hash=$(sha256sum "$checkout/package-lock.json")
  if [[ ! -f "$marker" || $(<"$marker") != "$lock_hash" ]]; then
    npm --prefix "$checkout" ci --include=dev
    printf '%s\n' "$lock_hash" > "$marker"
  fi
}

check_service() {
  curl --fail --silent --show-error --output /dev/null --max-time 5 \
    --retry 12 --retry-delay 1 --retry-connrefused --retry-max-time 25 "$1"
}

update_checkout "$backend_dir"
update_checkout "$admin_dir"
npm --prefix "$backend_dir" run build

PM2_HOME=/root/.pm2 pm2 restart tanson-backend
check_service http://127.0.0.1:4000/api/v1/health

npm --prefix "$admin_dir" run build
systemctl restart tanson-admin.service
check_service http://127.0.0.1:3003/login

printf 'Backend %s and admin %s are running.\n' \
  "$(git -C "$backend_dir" rev-parse --short HEAD)" \
  "$(git -C "$admin_dir" rev-parse --short HEAD)"
