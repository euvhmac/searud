# Database VM (spec 3.1, 3.3, 3.5 and 3.6, DP-03, DP-05): Postgres 17 in a container on
# Container-Optimized OS (COS), e2-micro (Always Free), us-central1-a, private only.
#
# No external IP and no NAT. The VM reaches Artifact Registry, Secret Manager and Cloud Storage
# through Private Google Access (network.tf); the owner reaches it with SSH through IAP:
#   gcloud compute ssh searud-db --zone us-central1-a --tunnel-through-iap
#
# Everything the VM runs comes from cloud-init. The scripts and units are real files in cloud-init/
# (so shellcheck can lint them); db.yaml.tftpl only embeds them. COS runs cloud-init on every boot
# and keeps /etc stateless, so the VM rebuilds its setup at each start and only the data disk
# holds state. A new user-data value takes effect on the next boot:
#   gcloud compute instances reset searud-db --zone us-central1-a
#
# Operation, recreation of the VM (every ~3 months, COS does not update itself), password rotation
# and restore: docs/runbooks/database.md.

locals {
  # The official Postgres image, pulled through the Docker Hub mirror (artifact_registry.tf).
  # Risk R05: the path of an official image inside the mirror (`library/postgres` or `postgres`) is
  # not documented. The owner runs the pre-check before the first apply (spec 3.4) and, if the
  # answer is `postgres`, sets postgres_image in terraform.tfvars (docs/runbooks/database.md).
  postgres_image = coalesce(var.postgres_image, "${var.region}-docker.pkg.dev/${var.project_id}/dockerhub/library/postgres:17.12-trixie")

  # /etc/searud/env: read by the scripts (sourced by sh) and by systemd (EnvironmentFile). No secrets.
  db_env_file = <<-EOT
    PROJECT_ID=${var.project_id}
    REGISTRY_HOST=${var.region}-docker.pkg.dev
    POSTGRES_IMAGE=${local.postgres_image}
    POSTGRES_USER=searud
    POSTGRES_DB=searud
    DB_SECRET_ID=${google_secret_manager_secret.db_password.secret_id}
    BACKUP_BUCKET=${google_storage_bucket.backups.name}
  EOT

  # Scripts and units, read as files. The CRLF to LF replacement is a second line of defence for a
  # Windows checkout (.gitattributes already forces LF): a stray CR breaks a script on the VM.
  cloud_init_sources = {
    mount_data_disk   = "scripts/mount-data-disk.sh"
    fetch_db_password = "scripts/fetch-db-password.sh"
    start_postgres    = "scripts/start-postgres.sh"
    pg_dump           = "scripts/pg-dump.sh"
    unit_data_disk    = "units/searud-data-disk.service"
    unit_postgres     = "units/searud-postgres.service"
    unit_pgdump       = "units/searud-pgdump.service"
    unit_pgdump_timer = "units/searud-pgdump.timer"
  }
  cloud_init_files = {
    for name, rel_path in local.cloud_init_sources :
    name => replace(file("${path.module}/cloud-init/${rel_path}"), "\r\n", "\n")
  }

  db_cloud_init = templatefile(
    "${path.module}/cloud-init/db.yaml.tftpl",
    merge(local.cloud_init_files, { env_file = local.db_env_file }),
  )
}

# The data disk is what matters: it holds the cluster. It survives the recreation of the VM, so it
# has prevent_destroy. Never `terraform destroy` it without a backup that was restored at least once.
# 10 GB here + 10 GB of boot disk = the 20 GB left in the Always Free 30 GB of standard disk.
resource "google_compute_disk" "data" {
  name        = "searud-db-data"
  description = "Postgres data of the Searud database VM, mounted at /mnt/disks/data"
  zone        = var.zone
  type        = "pd-standard"
  size        = 10

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.enabled]
}

resource "google_compute_instance" "db" {
  name                      = "searud-db"
  description               = "Searud Postgres 17 (container on COS). Setup: cloud-init, see infra/cloud-init/"
  zone                      = var.zone
  machine_type              = "e2-micro"
  tags                      = ["searud-db"] # the firewall rules in network.tf target this tag
  deletion_protection       = var.db_deletion_protection
  allow_stopping_for_update = true

  boot_disk {
    initialize_params {
      image = "cos-cloud/cos-stable"
      size  = 10
      type  = "pd-standard"
    }
  }

  attached_disk {
    source      = google_compute_disk.data.id
    device_name = "searud-data" # shows up as /dev/disk/by-id/google-searud-data
    mode        = "READ_WRITE"
  }

  network_interface {
    subnetwork = google_compute_subnetwork.db.id
    network_ip = google_compute_address.db.address
    # No access_config block: no external IP.
  }

  service_account {
    email  = google_service_account.db.email
    scopes = ["cloud-platform"] # what the account can do is limited by its IAM roles (iam.tf, backups.tf)
  }

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  scheduling {
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
    preemptible         = false # Always Free needs a standard (non-preemptible) VM
    provisioning_model  = "STANDARD"
  }

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
    cos-update-strategy    = "update_disabled" # predictable: no surprise reboot in the middle of a session
    google-logging-enabled = "true"
    user-data              = local.db_cloud_init
  }

  lifecycle {
    # cos-stable moves with every release. The image is picked once; the owner replaces the VM on
    # purpose (docs/runbooks/database.md), the plan never does it by itself.
    ignore_changes = [boot_disk[0].initialize_params[0].image]
  }

  # What the first boot needs to be there already: the mirror and the permission to read it, and
  # the first version of the password with the permission to read it.
  depends_on = [
    google_artifact_registry_repository.dockerhub,
    google_artifact_registry_repository_iam_member.db_dockerhub_reader,
    google_secret_manager_secret_version.db_password,
    google_secret_manager_secret_iam_member.readers,
  ]
}
