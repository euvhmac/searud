# APIs the project needs (spec 5.4).
# infra/scripts/bootstrap-state.sh already enabled serviceusage, cloudresourcemanager, iam and
# storage, and Cloud Run, Site Verification, Billing Budgets and Cloud Billing were active before
# Terraform. Terraform adopts all of them without changing anything.
#
# Resources that depend on an API use `depends_on = [google_project_service.enabled]` (or a
# reference that already implies it). A new API can take a minute to propagate: if `apply` fails
# with "API not enabled", wait a minute and run it again.
locals {
  required_apis = [
    "serviceusage.googleapis.com", "cloudresourcemanager.googleapis.com", "iam.googleapis.com",
    "iamcredentials.googleapis.com", "sts.googleapis.com", "compute.googleapis.com",
    "artifactregistry.googleapis.com", "secretmanager.googleapis.com", "run.googleapis.com",
    "storage.googleapis.com", "logging.googleapis.com", "monitoring.googleapis.com",
    "iap.googleapis.com", "oslogin.googleapis.com", "cloudbilling.googleapis.com",
    "billingbudgets.googleapis.com", "siteverification.googleapis.com",
  ]
}

resource "google_project_service" "enabled" {
  for_each                   = toset(local.required_apis)
  service                    = each.value
  disable_on_destroy         = false # never switch APIs off on destroy
  disable_dependent_services = false
}

# Project metadata, read-only. `project_number` (outputs.tf) uses it and so will the budget filter
# (S0-10): declare it only here, budget.tf must not declare it again.
data "google_project" "this" {
  project_id = var.project_id
}
