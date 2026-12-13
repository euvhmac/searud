#!/bin/sh
# Reads the database password from Secret Manager, with the token of the VM service account, and
# leaves it in /run/searud/db-password (tmpfs, mode 0600). Spec 3.5 and 3.6.
#
# start-postgres.sh calls this ONLY on the first start of the cluster (empty data directory), so
# rebooting the VM never depends on Secret Manager. The password has letters and digits only
# (secrets.tf), so it needs no escaping anywhere.
set -eu
# shellcheck source=/dev/null
. /etc/searud/env

# Token of the VM service account, from the metadata server (compact JSON on one line).
META=http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token
TOKEN="$(curl -fsS -H 'Metadata-Flavor: Google' "$META" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
[ -n "$TOKEN" ] || { echo "no access token" >&2; exit 1; }

# versions.access answers with pretty-printed JSON; payload.data is base64 (the tr below also takes
# the URL-safe alphabet, just in case).
RESP="$(curl -fsS -H "Authorization: Bearer ${TOKEN}" \
  "https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets/${DB_SECRET_ID}/versions/latest:access")"
B64="$(printf '%s' "$RESP" | sed -n 's/.*"data": *"\([^"]*\)".*/\1/p')"
[ -n "$B64" ] || { echo "no secret payload" >&2; exit 1; }

umask 077
mkdir -p /run/searud
printf '%s' "$B64" | tr '_-' '/+' | base64 -d > /run/searud/db-password.tmp
chown 999:999 /run/searud/db-password.tmp # uid of the `postgres` user in the Debian-based image
mv /run/searud/db-password.tmp /run/searud/db-password
