#!/bin/sh
# Daily logical backup, run by searud-pgdump.timer at 07:00 UTC (spec 3.7): pg_dump in custom
# format, uploaded to the backups bucket with the token of the VM service account.
#
# The dump goes to a temporary file on the data disk, which is removed on exit. The upload uses the
# Cloud Storage JSON API (uploadType=media), so the host only needs curl, sed and date. The VM
# service account has objectCreator on the bucket: it can add objects, never overwrite or delete
# them, and each name carries the UTC time, so a compromised VM cannot touch old backups.
# curl reads the whole file into memory (--data-binary): fine for a database of a few MB; switch to
# `-T "$OUT" -X POST` (streaming) if the dump ever reaches hundreds of MB.
set -eu
# shellcheck source=/dev/null
. /etc/searud/env

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="/mnt/disks/data/backups/searud-${STAMP}.dump"
trap 'rm -f "$OUT"' EXIT

/usr/bin/docker exec searud-postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$OUT"
[ -s "$OUT" ] || { echo "empty dump" >&2; exit 1; }

META=http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token
TOKEN="$(curl -fsS -H 'Metadata-Flavor: Google' "$META" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
[ -n "$TOKEN" ] || { echo "no access token" >&2; exit 1; }

curl -fsS --retry 3 --retry-delay 5 -X POST \
  -H "Authorization: Bearer ${TOKEN}" -H 'Content-Type: application/octet-stream' \
  --data-binary @"$OUT" \
  "https://storage.googleapis.com/upload/storage/v1/b/${BACKUP_BUCKET}/o?uploadType=media&name=pg%2Fsearud-${STAMP}.dump" > /dev/null
echo "backup ok: pg/searud-${STAMP}.dump ($(wc -c < "$OUT") bytes)"
