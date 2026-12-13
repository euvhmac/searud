# Backups of the database (spec 3.7, D15, DP-06): two independent mechanisms.
#
#   pg_dump   every day at 07:00 UTC, by searud-pgdump.timer on the VM, to the bucket below.
#   snapshot  every day at 08:00 UTC, of the data disk, kept for 7 days.
#
# Worst loss accepted in the sprint (RPO): 24 hours. Nothing alerts if a backup stops, so the owner
# checks it by hand once a month (risk R06, docs/runbooks/database.md).

resource "google_storage_bucket" "backups" {
  name                        = "${var.project_id}-backups"
  location                    = upper(var.region) # a single region: US-CENTRAL1
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true # the organization requires it
  public_access_prevention    = "enforced"
  force_destroy               = false # a bucket with backups never goes away with `destroy`

  # Dumps older than 30 days are deleted. If the backups stop for 30 days, nothing is left (R06).
  lifecycle_rule {
    action {
      type = "Delete"
    }
    condition {
      age = 30
    }
  }

  depends_on = [google_project_service.enabled]
}

# The VM can create objects and nothing else: it cannot overwrite or delete a backup, because
# overwriting needs storage.objects.delete. Each dump has a unique, dated name (pg-dump.sh), so a
# compromised VM cannot touch the old backups. The bucket also keeps deleted objects for 7 days
# (default soft delete).
resource "google_storage_bucket_iam_member" "db_backup_writer" {
  bucket = google_storage_bucket.backups.name
  role   = "roles/storage.objectCreator"
  member = google_service_account.db.member
}

# Daily snapshot of the data disk, kept for 7 days. start_time is UTC, on the hour (the provider
# documents 00, 04, 08, 12, 16 and 20): 08:00 UTC is 05:00 in Brasilia, an hour after the pg_dump.
# The policy is attached to the DISK, not to the VM: attaching it to the instance would recreate it.
# Snapshots are not covered by the Always Free allowance: ~1 to 3 GB of incremental data costs a few
# cents a month (spec 9).
resource "google_compute_resource_policy" "daily_snapshot" {
  name        = "searud-db-daily"
  description = "Daily snapshot of the Searud database data disk, kept for 7 days"
  region      = var.region

  snapshot_schedule_policy {
    schedule {
      daily_schedule {
        days_in_cycle = 1
        start_time    = "08:00"
      }
    }
    retention_policy {
      max_retention_days    = 7
      on_source_disk_delete = "KEEP_AUTO_SNAPSHOTS"
    }
    snapshot_properties {
      storage_locations = [var.region]
      guest_flush       = false # COS has no guest flush: Postgres recovers from the WAL
      labels            = { app = "searud" }
    }
  }

  depends_on = [google_project_service.enabled]
}

resource "google_compute_disk_resource_policy_attachment" "data" {
  name = google_compute_resource_policy.daily_snapshot.name
  disk = google_compute_disk.data.name
  zone = var.zone
}
