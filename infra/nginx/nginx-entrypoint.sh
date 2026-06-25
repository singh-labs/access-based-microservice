#!/bin/sh
# nginx-entrypoint.sh
# Runs envsubst with an EXPLICIT allowlist so only our env vars are substituted.
# This prevents nginx built-in variables ($uri, $host, $request_uri, etc.)
# from being accidentally clobbered by a blanket envsubst call.
#
# Required env vars (for proxy-type apps):
#   API_UPSTREAM — URL of the backend API (e.g. http://portal-backend:3000)

set -e

TEMPLATE="/etc/nginx/templates/default.conf.template"
OUTPUT="/etc/nginx/conf.d/default.conf"

# For static-only apps (NGINX_TYPE=static), the template is not present.
# The static.conf has already been written to /etc/nginx/conf.d/default.conf
# at image build time, so there is nothing to substitute.
if [ ! -f "${TEMPLATE}" ]; then
  echo "[nginx-entrypoint] No template found — running as static app (no API proxy)"
  exit 0
fi

if [ -z "${API_UPSTREAM}" ]; then
  echo "[nginx-entrypoint] WARNING: API_UPSTREAM is not set. Defaulting to http://portal-backend:3000"
  export API_UPSTREAM="http://portal-backend:3000"
fi

echo "[nginx-entrypoint] Generating nginx config from template..."
echo "[nginx-entrypoint] API_UPSTREAM=${API_UPSTREAM}"

# Only substitute ${API_UPSTREAM} — leave all nginx $vars untouched
envsubst '${API_UPSTREAM}' < "${TEMPLATE}" > "${OUTPUT}"

echo "[nginx-entrypoint] Config written to ${OUTPUT}"
