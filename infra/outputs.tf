# Nothing sensitive goes here (spec 5.10). Each task adds the outputs of its own resources:
# S0-06 (project), S0-08 (database and backups) and S0-10 (Cloud Run, domain, WIF, GitHub variables).

output "project_number" {
  description = "Numeric ID of the GCP project (budget filter, IAM principals)."
  value       = data.google_project.this.number
}

# Database VM and backups (S0-08).

output "db_internal_ip" {
  description = "Fixed internal IP of the database VM. Cloud Run reaches Postgres at <this IP>:5432 through Direct VPC egress (S0-10)."
  value       = google_compute_instance.db.network_interface[0].network_ip
}

output "db_instance_name" {
  description = "Name of the database VM, for gcloud compute ssh --tunnel-through-iap."
  value       = google_compute_instance.db.name
}

output "db_zone" {
  description = "Zone of the database VM, for the --zone flag of gcloud compute."
  value       = google_compute_instance.db.zone
}

output "backups_bucket" {
  description = "Bucket that receives the daily pg_dump (objects under pg/)."
  value       = google_storage_bucket.backups.name
}

# Cloud Run and the domain (S0-10).

output "cloud_run_url" {
  description = "The *.run.app URL of the service. It stays enabled: diagnostics and the deploy smoke test use it, and it is the plan B if the domain mapping fails (risk R01)."
  value       = google_cloud_run_v2_service.searud.uri
}

output "domain_mapping_dns_records" {
  description = "DNS records Google expects for the mapped domain. The CNAME that already exists (searud -> ghs.googlehosted.com) must match them."
  value       = try(google_cloud_run_domain_mapping.searud.status[0].resource_records, [])
}

output "app_image_repo" {
  description = "Image repository of the app. The deploy workflow pushes <this>:<git sha>."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}/app"
}

# Workload Identity Federation and the deploy workflow (S0-10).

output "wif_provider" {
  description = "Full name of the Workload Identity provider (variable WIF_PROVIDER of the GitHub Environment)."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "deploy_sa_email" {
  description = "E-mail of the deploy service account (variable DEPLOY_SA_EMAIL of the GitHub Environment; also the DEPLOY_SA_EMAIL of the app)."
  value       = google_service_account.deploy.email
}

# Ready for S0-18: terraform output -json github_environment_variables, and then for each NAME
#   gh variable set <NAME> --env production --body <value>
# Copy PUBLIC_URL exactly as it is, with no trailing slash: it is the audience of the ID token the
# deploy workflow presents to /internal/live-sessions, and the app compares it with its own PUBLIC_URL.
# DEPLOY_ENABLED is a repository variable (S0-17 and S0-18), not part of this map.
output "github_environment_variables" {
  description = "Variables of the GitHub Environment `production` that the deploy workflow reads (spec 5.10). PUBLIC_URL has no trailing slash on purpose."
  value = {
    GCP_PROJECT_ID  = var.project_id
    GCP_REGION      = var.region
    WIF_PROVIDER    = google_iam_workload_identity_pool_provider.github.name
    DEPLOY_SA_EMAIL = google_service_account.deploy.email
    PUBLIC_URL      = local.public_url
  }
}
