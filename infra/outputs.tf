# Nothing sensitive goes here (spec 5.10). The other outputs arrive with their resources:
# S0-10 (Cloud Run, WIF, GitHub variables).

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
