provider "google" {
  project = var.project_id
  region  = var.region
  zone    = var.zone

  # The Billing Budgets API (S0-10) needs a quota project when `apply` runs with user credentials.
  # The account needs serviceusage.services.use, which the project Owner already has.
  user_project_override = true
  billing_project       = var.project_id
}

# Used for generated secrets (S0-07); the values never reach the state (ephemeral resources).
provider "random" {}
