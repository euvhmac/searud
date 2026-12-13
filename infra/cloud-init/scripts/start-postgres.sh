#!/bin/sh
# Starts the Postgres container in the foreground. searud-postgres.service runs this script and
# starts it again if it stops (spec 3.5).
#
# POSTGRES_PASSWORD_FILE is passed ONLY while the data directory is empty (first start of the
# cluster): the official image reads it to create the `searud` role and ignores it afterwards, so
# restarts and reboots never depend on Secret Manager.
set -eu
# shellcheck source=/dev/null
. /etc/searud/env

DATA=/mnt/disks/data/postgres

# Never start on a data directory that is not on the data disk: an unmounted /mnt/disks/data (stateless
# on COS) would look like a first start and create a new, throwaway cluster on the boot disk or in memory.
mountpoint -q /mnt/disks/data || { echo "/mnt/disks/data is not mounted: not starting" >&2; exit 1; }

set -- run --rm --name searud-postgres --shm-size=128m -p 5432:5432 \
  --log-driver json-file --log-opt max-size=10m --log-opt max-file=3 \
  -e POSTGRES_USER="$POSTGRES_USER" -e POSTGRES_DB="$POSTGRES_DB" \
  -e PGDATA=/var/lib/postgresql/data/pgdata \
  -v "$DATA":/var/lib/postgresql/data
if [ ! -s "$DATA/pgdata/PG_VERSION" ]; then
  echo "empty data directory: first start of the cluster, reading the password from Secret Manager"
  /etc/searud/fetch-db-password.sh
  set -- "$@" -e POSTGRES_PASSWORD_FILE=/run/secrets/db_password \
    -v /run/searud/db-password:/run/secrets/db_password:ro
else
  echo "existing cluster found: starting without Secret Manager"
fi

# Settings sized for 1 GB of RAM shared with COS and Docker (risk R04). synchronous_commit stays at
# its default (on): "persist before broadcasting" depends on durable commits.
exec /usr/bin/docker "$@" "$POSTGRES_IMAGE" \
  -c shared_buffers=128MB -c effective_cache_size=384MB -c work_mem=4MB \
  -c maintenance_work_mem=32MB -c max_connections=30 -c wal_compression=on \
  -c log_min_duration_statement=500 -c timezone=UTC -c log_timezone=UTC
