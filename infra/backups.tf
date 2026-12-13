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
