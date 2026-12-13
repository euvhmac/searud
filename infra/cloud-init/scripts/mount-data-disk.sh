#!/bin/sh
# Formats the data disk only when it has no filesystem, then mounts it (spec 3.5).
#
# Runs on every boot, from searud-data-disk.service. /etc and /mnt/disks are stateless on
# Container-Optimized OS, so the mount does not survive a reboot, but the data on the disk does.
set -eu

DEV=/dev/disk/by-id/google-searud-data # device_name of the attached disk (database_vm.tf)
MNT=/mnt/disks/data
SAMPLE=/run/searud-data-disk.sample

# The disk is attached before the OS starts; give udev a moment to create the symlink.
i=0
while [ ! -e "$DEV" ] && [ "$i" -lt 30 ]; do
  sleep 1
  i=$((i + 1))
done
[ -e "$DEV" ] || { echo "$DEV not found" >&2; exit 1; }

# True only when the first MiB of the disk was read in full and is all zeros, which is how a new
# persistent disk reads. Every step is checked on its own, so a read error or a missing tool
# answers "not blank".
is_blank() {
  rm -f "$SAMPLE" "$SAMPLE.nonzero"
  head -c 1048576 "$DEV" > "$SAMPLE" || return 1
  size="$(wc -c < "$SAMPLE")" || return 1
  [ "$size" -eq 1048576 ] 2>/dev/null || return 1
  tr -d '\000' < "$SAMPLE" > "$SAMPLE.nonzero" || return 1
  [ -f "$SAMPLE.nonzero" ] && [ ! -s "$SAMPLE.nonzero" ]
}

# Format only a disk with no filesystem at all. The `fsck || mkfs` recipe is avoided on purpose: it
# would format a disk that has a recoverable error. blkid exits 0 when it identifies something and 2
# when it identifies nothing, but it also exits 2 when it cannot open or read the device, so exit 2
# alone is not proof of a blank disk: the disk must also read as zeros (is_blank). Any other result
# (a missing blkid, an ambiguous probe) stops here instead of risking the data.
rc=0
blkid "$DEV" >/dev/null 2>&1 || rc=$?
case "$rc" in
  0) ;;
  2)
    if is_blank; then
      rm -f "$SAMPLE" "$SAMPLE.nonzero"
      echo "no filesystem on $DEV and it reads as zeros: creating ext4"
      mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$DEV"
    else
      rm -f "$SAMPLE" "$SAMPLE.nonzero"
      echo "blkid found no filesystem on $DEV, but the disk is not blank or could not be read: not formatting" >&2
      exit 1
    fi
    ;;
  *)
    echo "blkid failed on $DEV with status $rc: not formatting" >&2
    exit 1
    ;;
esac

mkdir -p "$MNT"
mountpoint -q "$MNT" || mount -o discard,noatime,defaults "$DEV" "$MNT"
mkdir -p "$MNT/postgres" "$MNT/backups"
