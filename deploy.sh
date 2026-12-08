#!/usr/bin/env bash
#
# Deploys on the VM: code, dependencies, database, one pm2 process.
#
# The crawl never runs here (CLAUDE.md rule 5): the database is built on the
# developer's machine, packed with `npm run pack`, and sent with scp. This
# script installs that archive (data/tres-comas.sqlite and data/images/,
# which travel together) and restarts the server, which only reads them.
#
# Idempotent: run it as often as needed, a reboot included. Each step looks
# at the state before acting.
#
#   scp data/tres-comas-data.tar.gz{,.sha256} vm:~/tres-comas/incoming/
#   ./deploy.sh                 # code, dependencies, database if new, server
#   ./deploy.sh --no-pull       # leave the repository as it is
#   ./deploy.sh --force-db      # reinstall the database even if it matches
#   ./deploy.sh --skip-swap     # leave the swap alone
#   PORT=3002 ./deploy.sh       # another port (default 3001)
#
set -euo pipefail

APP_NAME="${APP_NAME:-tres_comas}"
PORT="${PORT:-3001}"
SWAP_SIZE="${SWAP_SIZE:-2G}"
SWAP_FILE="${SWAP_FILE:-/swapfile}"
# Low on purpose: the swap is a safety net under real pressure, not storage.
SWAPPINESS=10
# V8 sizes its heap from the physical RAM and ignores the swap: bounded here.
HEAP_MB="${HEAP_MB:-150}"
ARCHIVE_NAME="tres-comas-data.tar.gz"

DO_PULL=1
SKIP_SWAP=0
FORCE_DB=0
for arg in "$@"; do
  case "$arg" in
    --no-pull) DO_PULL=0 ;;
    --skip-swap) SKIP_SWAP=1 ;;
    --force-db) FORCE_DB=1 ;;
    -h|--help) sed -n '3,19p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (see --help)" >&2; exit 1 ;;
  esac
done

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '    \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '    \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m==> ERROR\033[0m %s\n' "$*" >&2; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
INCOMING="$ROOT/incoming"
DATA="$ROOT/data"

# ---------- prerequisites ----------

[ "$(uname -s)" = "Linux" ] || die "This script targets the Linux VM (uname = $(uname -s))."
command -v node >/dev/null || die "node not found."
command -v npm  >/dev/null || die "npm not found."
command -v tar  >/dev/null || die "tar not found."
[ -f "$ROOT/package.json" ] || die "package.json missing: wrong directory?"
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' \
  || die "Node 24 or later is required (found $(node --version))."

if [ "$(id -u)" -eq 0 ]; then SUDO=""
elif command -v sudo >/dev/null; then SUDO="sudo"
else SUDO=""; fi

# ---------- 0. code ----------

log "Repository"
if [ "$DO_PULL" -eq 0 ]; then
  ok "left as it is (--no-pull)."
else
  # --ff-only: the repository is only a mirror here; a divergence is an
  # anomaly to see fail, not to merge behind anybody's back.
  # bash reads a script as it runs: if the pull rewrites deploy.sh, the rest is
  # read at the wrong offset, so start again on the new version (once).
  deploy_before="$(cksum < "$0")"
  git -C "$ROOT" pull --ff-only
  if [ "$deploy_before" != "$(cksum < "$0")" ] && [ "${DEPLOY_REEXEC:-0}" -eq 0 ]; then
    log "  deploy.sh changed: restarting on the new version…"
    DEPLOY_REEXEC=1 exec bash "$0" "$@" --no-pull
  fi
  ok "code at $(git -C "$ROOT" rev-parse --short HEAD)."
fi

# ---------- 1. swap ----------

to_bytes() {
  case "$1" in
    *G|*g) echo $(( ${1%[Gg]} * 1024 * 1024 * 1024 )) ;;
    *M|*m) echo $(( ${1%[Mm]} * 1024 * 1024 )) ;;
    *)     echo "$1" ;;
  esac
}

setup_swap() {
  local want have
  want=$(to_bytes "$SWAP_SIZE")
  have=$(( $(awk '/^SwapTotal:/ {print $2}' /proc/meminfo) * 1024 ))

  log "Swap"
  # mkswap keeps a header page out of SwapTotal: a 2G file shows 4 KiB short.
  # Without the slack the right swap looks too small and gets swapoff'd.
  if [ "$have" -ge $(( want - 1024 * 1024 )) ]; then
    ok "already $(( have / 1024 / 1024 )) Mo active (>= $SWAP_SIZE), nothing to do."
  elif awk -v f="$SWAP_FILE" '$1 == f { found = 1 } END { exit !found }' /proc/swaps; then
    # Resizing means swapoff, which pulls every swapped page back into a full
    # RAM: on this VM it froze the machine for half an hour. Left to a person.
    warn "$SWAP_FILE is active but smaller than $SWAP_SIZE: left as it is (resize it by hand, server stopped)."
  else
    [ -n "$SUDO" ] || [ "$(id -u)" -eq 0 ] \
      || die "not enough swap and neither root nor sudo to create it. Use sudo, or --skip-swap."
    if [ -e "$SWAP_FILE" ]; then
      # present but not active: typically after a reboot without a fstab entry.
      if $SUDO swapon "$SWAP_FILE" 2>/dev/null; then
        ok "$SWAP_FILE reactivated."
      else
        warn "cannot reactivate $SWAP_FILE, recreating it."
        $SUDO swapoff "$SWAP_FILE" 2>/dev/null || true
        $SUDO rm -f "$SWAP_FILE"
      fi
    fi
    if [ ! -e "$SWAP_FILE" ]; then
      log "  creating $SWAP_FILE ($SWAP_SIZE)…"
      # fallocate fails on some filesystems; dd works everywhere.
      if ! $SUDO fallocate -l "$SWAP_SIZE" "$SWAP_FILE" 2>/dev/null; then
        warn "no fallocate, falling back on dd (slower)."
        $SUDO dd if=/dev/zero of="$SWAP_FILE" bs=1M count=$(( want / 1024 / 1024 )) status=none
      fi
      $SUDO chmod 600 "$SWAP_FILE"
      $SUDO mkswap "$SWAP_FILE" >/dev/null
      $SUDO swapon "$SWAP_FILE"
      ok "swapfile active."
    fi
    if ! grep -qs "^$SWAP_FILE " /etc/fstab; then
      printf '%s none swap sw 0 0\n' "$SWAP_FILE" | $SUDO tee -a /etc/fstab >/dev/null
      ok "added to /etc/fstab (survives a reboot)."
    fi
  fi
  if [ -n "$SUDO" ] || [ "$(id -u)" -eq 0 ]; then
    $SUDO sysctl -q -w vm.swappiness=$SWAPPINESS
    printf 'vm.swappiness=%s\n' "$SWAPPINESS" | $SUDO tee /etc/sysctl.d/99-tres-comas.conf >/dev/null
    ok "vm.swappiness=$SWAPPINESS (persisted)."
  fi
}

if [ "$SKIP_SWAP" -eq 1 ]; then log "Swap: skipped (--skip-swap)."; else setup_swap; fi

# ---------- 2. dependencies ----------

log "npm dependencies"
if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi
ok "up to date."

if ! command -v pm2 >/dev/null; then
  log "Installing pm2…"
  $SUDO npm install -g pm2
fi
ok "pm2 $(pm2 --version)"

# ---------- 3. database ----------

# The archive's hash is kept next to the installed data: the same archive is
# not installed twice, and the server is not cut for nothing.
log "Database"
ARCHIVE="$INCOMING/$ARCHIVE_NAME"
STAMP="$DATA/.installed-sha256"
DB_INSTALL_FAILED=0
if [ ! -f "$ARCHIVE" ]; then
  if [ -f "$DATA/tres-comas.sqlite" ]; then
    ok "no new archive in incoming/, keeping the installed database."
  else
    die "no database: scp $ARCHIVE_NAME and its .sha256 into $INCOMING/ (npm run pack builds them)."
  fi
else
  [ -f "$ARCHIVE.sha256" ] || die "$ARCHIVE.sha256 missing: send both files."
  expected="$(awk '{print $1}' "$ARCHIVE.sha256")"
  actual="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
  [ "$expected" = "$actual" ] || die "archive corrupted or truncated (sha256 $actual, expected $expected)."
  if [ "$FORCE_DB" -eq 0 ] && [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$actual" ]; then
    ok "this archive is already installed."
  else
    # Unpacked beside the live data and checked before anything moves: a
    # broken archive leaves the running database untouched.
    NEXT="$ROOT/data.next"
    rm -rf "$NEXT"
    mkdir -p "$NEXT"
    if tar -xzf "$ARCHIVE" -C "$NEXT" \
       && [ -s "$NEXT/tres-comas.sqlite" ] && [ -d "$NEXT/images" ]; then
      echo "$actual" > "$NEXT/.installed-sha256"
      # The server holds the file open: stop it for the swap of folders.
      pm2 stop "$APP_NAME" >/dev/null 2>&1 || true
      rm -rf "$ROOT/data.previous"
      [ -d "$DATA" ] && mv "$DATA" "$ROOT/data.previous"
      mv "$NEXT" "$DATA"
      ok "database and images installed (previous kept in data.previous/)."
    else
      rm -rf "$NEXT"
      warn "archive unusable: restarting on the installed database."
      DB_INSTALL_FAILED=1
    fi
  fi
fi

# ---------- 4. server ----------

# node is started directly, not through `npm start`: pm2 then supervises the
# real process (memory measured right, --node-args honoured). The interpreter
# is the node checked above: pm2's daemon may run on an older one.
log "pm2: $APP_NAME (src/server/index.js on port $PORT, node $(node --version))"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then pm2 delete "$APP_NAME" >/dev/null; fi
PORT="$PORT" pm2 start src/server/index.js --name "$APP_NAME" --cwd "$ROOT" --time \
  --interpreter "$(command -v node)" \
  --node-args="--max-old-space-size=$HEAP_MB" >/dev/null
ok "started (V8 heap bounded to $HEAP_MB Mo)."

pm2 save >/dev/null
ok "pm2 list saved."

if [ -n "$SUDO" ] || [ "$(id -u)" -eq 0 ]; then
  if ! systemctl is-enabled pm2-"$(id -un)" >/dev/null 2>&1; then
    $SUDO env PATH="$PATH" pm2 startup systemd -u "$(id -un)" --hp "$HOME" >/dev/null \
      && ok "pm2 will restart at boot." \
      || warn "pm2 startup failed: run it by hand."
  fi
fi

# ---------- 5. check ----------

# The server refuses a database at another schema version and exits: the
# answer tells whether the data and the code agree.
log "Check"
sleep 2
# /api/map also lays the map out, which takes seconds once per database:
# asked here, no visitor waits for it.
if curl -fsS --max-time 60 "http://127.0.0.1:$PORT/api/map" >/dev/null 2>&1; then
  ok "the map answers on port $PORT."
else
  warn "no answer from /api/map: pm2 logs $APP_NAME"
  DB_INSTALL_FAILED=1
fi

echo
pm2 status
echo
log "Done."
echo "    logs: pm2 logs $APP_NAME      memory: free -h"
echo "    nginx and TLS: deploy/nginx.conf, docs/ARCHITECTURE.md § Deployment"

# Non-zero AFTER the fact: the site may be up on the old data, but this run
# did not deliver what it was asked to.
[ "$DB_INSTALL_FAILED" -eq 0 ] || exit 1
