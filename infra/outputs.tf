# Nothing sensitive goes here (spec 5.10). The other outputs arrive with their resources:
# S0-08 (database VM and backups) and S0-10 (Cloud Run, WIF, GitHub variables).

output "project_number" {
  description = "Numeric ID of the GCP project (budget filter, IAM principals)."
  value       = data.google_project.this.number
}
