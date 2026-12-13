#!/bin/sh
# Formats the data disk only when it has no filesystem, then mounts it (spec 3.5).
#
# Runs on every boot, from searud-data-disk.service. /etc and /mnt/disks are stateless on
# Container-Optimized OS, so the mount does not survive a reboot, but the data on the disk does.
set -eu

DEV=/dev/disk/by-id/google-searud-data # device_name of the attached disk (database_vm.tf)
MNT=/mnt/disks/data

# The disk is attached before the OS starts; give udev a moment to create the symlink.
i=0
while [ ! -e "$DEV" ] && [ "$i" -lt 30 ]; do
  sleep 1
  i=$((i + 1))
done
[ -e "$DEV" ] || { echo "$DEV not found" >&2; exit 1; }

# Format only a disk with no filesystem at all. The `fsck || mkfs` recipe is avoided on purpose: it
# would format a disk that has a recoverable error. blkid exits 2 when it finds nothing to identify;
# any other result (a missing blkid, an I/O error) stops here instead of risking the data.
rc=0
blkid "$DEV" >/dev/null 2>&1 || rc=$?
case "$rc" in
  0) ;;
  2)
    echo "no filesystem on $DEV: creating ext4"
    mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$DEV"
    ;;
  *)
    echo "blkid failed on $DEV with status $rc: not formatting" >&2
    exit 1
    ;;
esac

mkdir -p "$MNT"
mountpoint -q "$MNT" || mount -o discard,noatime,defaults "$DEV" "$MNT"
mkdir -p "$MNT/postgres" "$MNT/backups"
