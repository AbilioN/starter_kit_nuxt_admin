#!/usr/bin/env bash
# Runs the admin panel's end-to-end tests (tests/e2e) against the running
# local stack: the backend API on :8006 and the Nuxt dev server on :3000.
#
#   npm run test:e2e                  # the whole suite
#   npm run test:e2e -- roles         # only files matching "roles"
#   npm run test:e2e -- -g "super"    # only tests whose title matches
#
# What it does:
#   1. Gives the "e2e" tenant a fresh database (`php artisan
#      e2e:reset-tenant` in the backend), so every run starts from a newly
#      provisioned tenant and no run touches another tenant's data.
#   2. Runs Playwright inside Docker. socat mirrors :3000 and :8006 into the
#      container, so the page is served from localhost exactly as in a real
#      browser: the app calls the API at localhost:8006, and any other origin
#      changes CORS and what the browser sends. It mirrors the customer
#      platform (:8010) and its Mailpit (:8025) too, for the portal tests;
#      those two need not be running for the rest of the suite.
#
# Environment:
#   BACKEND_DIR  the backend checkout (default: ../starter_kit_backend)
#   NUXT_PORT    the panel's port (default: 3000)
#   E2E_HOST     how the container reaches the host (default:
#                host.docker.internal; on Linux without Docker Desktop try
#                172.17.0.1)
#
# After a failure, `npx playwright show-report` opens the HTML report, and
# test-results/ holds a trace and a screenshot of each failed test.
set -euo pipefail

PANEL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_DIR="${BACKEND_DIR:-$PANEL_DIR/../starter_kit_backend}"
PANEL_PORT="${NUXT_PORT:-3000}"
API_PORT=8006
PLATFORM_PORT="${PLATFORM_PORT:-8010}"
MAILPIT_PORT="${MAILPIT_PORT:-8025}"
HOST_ADDR="${E2E_HOST:-host.docker.internal}"

fail() { echo "e2e: $*" >&2; exit 1; }

[ -d "$PANEL_DIR/node_modules/@playwright/test" ] || fail "run npm install first."
[ -d "$BACKEND_DIR" ] || fail "no backend at $BACKEND_DIR (set BACKEND_DIR)."

curl -s -o /dev/null -m 5 "http://localhost:$API_PORT/api/health" \
  || fail "the API is not answering on :$API_PORT. Start the stack (./start.sh in the root folder)."
curl -s -o /dev/null -m 20 "http://localhost:$PANEL_PORT/" \
  || fail "the panel is not answering on :$PANEL_PORT. Start the dev server (./start.sh in the root folder)."

echo "e2e: resetting the e2e tenant..."
(cd "$BACKEND_DIR" && docker compose exec -T app php artisan e2e:reset-tenant 2>/dev/null) \
  || fail "e2e:reset-tenant failed (is the backend's app container up, with APP_ENV=local?)."

PW_VERSION="$(node -p "require('$PANEL_DIR/node_modules/@playwright/test/package.json').version")"
IMAGE="starter-kit-e2e:$PW_VERSION"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "e2e: building $IMAGE (once per Playwright version)..."
  docker build -q -t "$IMAGE" --build-arg PLAYWRIGHT_VERSION="$PW_VERSION" "$PANEL_DIR/tests/e2e" >/dev/null
fi

# Run as the host user so test-results/ and playwright-report/ are not
# root-owned. Both ports are above 1024, so socat needs no privileges.
status=0
docker run --rm --init --ipc=host \
  --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PANEL_DIR":/w -w /w \
  -e CI="${CI:-}" \
  -e E2E_BASE_URL="http://localhost:$PANEL_PORT" \
  -e E2E_API_URL="http://localhost:$API_PORT/api/admin" \
  -e E2E_PLATFORM_URL="http://localhost:$PLATFORM_PORT" \
  -e E2E_MAILPIT_URL="http://localhost:$MAILPIT_PORT" \
  -e PANEL_PORT="$PANEL_PORT" -e API_PORT="$API_PORT" -e HOST_ADDR="$HOST_ADDR" \
  -e PLATFORM_PORT="$PLATFORM_PORT" -e MAILPIT_PORT="$MAILPIT_PORT" \
  "$IMAGE" sh -c '
    socat TCP-LISTEN:$PANEL_PORT,fork,reuseaddr TCP:$HOST_ADDR:$PANEL_PORT &
    socat TCP-LISTEN:$API_PORT,fork,reuseaddr TCP:$HOST_ADDR:$API_PORT &
    socat TCP-LISTEN:$PLATFORM_PORT,fork,reuseaddr TCP:$HOST_ADDR:$PLATFORM_PORT &
    socat TCP-LISTEN:$MAILPIT_PORT,fork,reuseaddr TCP:$HOST_ADDR:$MAILPIT_PORT &
    exec npx playwright test "$@"
  ' sh "$@" || status=$?

# The suite lists the e2e tenant in the platform's directory under a
# throwaway name, and that directory is the one a person browses locally:
# take it out again, whatever the outcome. Never changes the exit status.
(cd "$BACKEND_DIR" && docker compose exec -T app php artisan e2e:unlist 2>/dev/null) >/dev/null \
  || echo "e2e: could not unlist the e2e tenant (php artisan e2e:unlist)."

exit "$status"
