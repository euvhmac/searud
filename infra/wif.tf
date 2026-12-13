# Workload Identity Federation (spec 5.7 and 5.8, DP-12, risk R10): how GitHub Actions deploys
# without a key. The organization forbids service account keys, and none exists.
#
# The deploy workflow (S0-17) exchanges its GitHub OIDC token for a short-lived Google credential
# and acts as `searud-deploy`. This file has the pool and the provider, the rule that lets only the
# `main` branch of this repository in, and everything `searud-deploy` is allowed to do. It has no
# project-level role (iam.tf has the only ones, for the database VM).
#
# R10: pool and provider IDs are not reusable for ~30 days after a delete, so `prevent_destroy` is on
# for both, and nobody renames them. Do not run `terraform destroy`, and do not "test" by deleting and
# recreating them (docs/runbooks/terraform.md, section 5).

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "searud-github"
  display_name              = "Searud GitHub Actions"
  description               = "Deploy of the Searud repository from GitHub Actions. No keys."

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.enabled]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "GitHub Actions OIDC"

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository"    = "assertion.repository"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.ref"           = "assertion.ref"
    "attribute.environment"   = "assertion.environment"
  }

  # Only the main branch of this repository, running in the `production` Environment, gets a
  # credential. `stack.md` asks for repository + main; the numeric repository ID and the Environment
  # are the reinforcement of DP-12: the ID stops anyone who recreates a repository with the same name
  # (or receives the name after a transfer); the Environment makes the deploy job the only one that
  # passes (its branch policy admits only `main`, S0-11). `assertion.sub` is not used on purpose:
  # GitHub lets owners change its format (immutable subject claims).
  attribute_condition = join(" && ", [
    "assertion.repository == '${var.github_owner}/${var.github_repo}'",
    "assertion.repository_id == '${var.github_repository_id}'",
    "assertion.ref == 'refs/heads/main'",
    "assertion.environment == 'production'",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Who can act as the deploy service account: any identity of the pool that carries this repository
# (the provider condition above already narrows which tokens enter the pool). This role is also what
# lets the workflow ask Google for the ID token it presents to /internal/live-sessions
# (iam.serviceAccounts.getOpenIdToken).
resource "google_service_account_iam_member" "deploy_wif" {
  service_account_id = google_service_account.deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_owner}/${var.github_repo}"
}

# What `searud-deploy` can do (spec 5.7), each grant on the resource itself, none on the project.
# If a `gcloud` step of the deploy workflow fails with USER_PROJECT_DENIED, the fix is to add
# roles/serviceusage.serviceUsageConsumer to this service account, with the reason in the PR; it is
# not granted in advance.

# Push the image (`app:<git sha>`) to the app repository.
resource "google_artifact_registry_repository_iam_member" "deploy_writer" {
  project    = var.project_id
  location   = google_artifact_registry_repository.app.location
  repository = google_artifact_registry_repository.app.name
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.deploy.member
}

# `gcloud run services update`, `jobs update`, `jobs execute --args --wait` and `describe`. The
# developer role cannot change who may call the service or the job (no setIamPolicy).
resource "google_cloud_run_v2_service_iam_member" "deploy_developer" {
  project  = var.project_id
  location = google_cloud_run_v2_service.searud.location
  name     = google_cloud_run_v2_service.searud.name
  role     = "roles/run.developer"
  member   = google_service_account.deploy.member
}

resource "google_cloud_run_v2_job_iam_member" "deploy_developer" {
  project  = var.project_id
  location = google_cloud_run_v2_job.searud.location
  name     = google_cloud_run_v2_job.searud.name
  role     = "roles/run.developer"
  member   = google_service_account.deploy.member
}

# The deploy creates revisions and job versions that run as these two accounts (actAs).
resource "google_service_account_iam_member" "deploy_act_as" {
  for_each = {
    run = google_service_account.run.name
    job = google_service_account.job.name
  }

  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deploy.member
}
