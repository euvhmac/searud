# Service accounts and least-privilege roles (spec 4.4, 5.6 and 5.7, DP-07, DP-10).
#
# Four service accounts, none with a key: the organization forbids keys and nothing needs one.
# The only project-level roles go to the database VM, for logs and metrics. Everything else is
# granted on the resource itself: the secrets here, the backups bucket in S0-08.
#
# `searud-deploy` gets no project role at all. Its bindings (writer on the `searud` repository,
# developer on the Cloud Run service and job, actAs on `searud-run` and `searud-job`, and the
# Workload Identity user that lets GitHub assume it) belong to S0-10 (wif.tf).
#
# IAM is eventually consistent: if `apply` fails with "Service account ... does not exist" right
# after creating the accounts, run it again.

resource "google_service_account" "run" {
  account_id   = "searud-run"
  display_name = "Searud Cloud Run service"
  description  = "Runs the Searud web service. Reads the db password, the cookie secret and the OAuth client secret."

  depends_on = [google_project_service.enabled]
}

resource "google_service_account" "job" {
  account_id   = "searud-job"
  display_name = "Searud Cloud Run job"
  description  = "Runs migrations and the whitelist sync. Reads the db password and the whitelist."

  depends_on = [google_project_service.enabled]
}

resource "google_service_account" "db" {
  account_id   = "searud-db"
  display_name = "Searud database VM"
  description  = "Runs the Postgres VM: reads the db password on first boot, pulls the image from the Docker Hub mirror, writes logs, metrics and backups."

  depends_on = [google_project_service.enabled]
}

resource "google_service_account" "deploy" {
  account_id   = "searud-deploy"
  display_name = "Searud deploy (GitHub Actions)"
  description  = "Assumed by the deploy workflow through Workload Identity Federation (S0-10). It has no key."

  depends_on = [google_project_service.enabled]
}

# Who reads which secret (spec 4.4 and 5.6): six bindings, each on the secret itself (never on the
# project), role secretAccessor. Cloud Run reads `latest` as environment variables when an instance
# starts; the VM reads the db password only on the first boot of the cluster.
locals {
  # Keys read as "<service account>/<secret>" in plans and in the state.
  secret_readers = {
    "run/db-password"         = { secret_id = google_secret_manager_secret.db_password.secret_id, member = google_service_account.run.member }
    "run/cookie-secret"       = { secret_id = google_secret_manager_secret.cookie_secret.secret_id, member = google_service_account.run.member }
    "run/oauth-client-secret" = { secret_id = google_secret_manager_secret.oauth_client_secret.secret_id, member = google_service_account.run.member }
    "job/db-password"         = { secret_id = google_secret_manager_secret.db_password.secret_id, member = google_service_account.job.member }
    "job/allowed-emails"      = { secret_id = google_secret_manager_secret.allowed_emails.secret_id, member = google_service_account.job.member }
    "db/db-password"          = { secret_id = google_secret_manager_secret.db_password.secret_id, member = google_service_account.db.member }
  }
}

# The Cloud Run service depends on this resource (S0-10): do not rename it.
resource "google_secret_manager_secret_iam_member" "readers" {
  for_each = local.secret_readers

  secret_id = each.value.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = each.value.member
}

# Database VM: the only project-level roles of the sprint.
resource "google_project_iam_member" "db_log_writer" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = google_service_account.db.member
}

resource "google_project_iam_member" "db_metric_writer" {
  project = var.project_id
  role    = "roles/monitoring.metricWriter"
  member  = google_service_account.db.member
}

# Database VM: pulls the Postgres image from the Docker Hub mirror. The first pull is what makes the
# registry fetch the image from Docker Hub; validating that this role is enough is part of S0-08
# (spec 3.4). The backups bucket binding (objectCreator) comes with the bucket, in S0-08.
resource "google_artifact_registry_repository_iam_member" "db_dockerhub_reader" {
  project    = var.project_id
  location   = google_artifact_registry_repository.dockerhub.location
  repository = google_artifact_registry_repository.dockerhub.name
  role       = "roles/artifactregistry.reader"
  member     = google_service_account.db.member
}
