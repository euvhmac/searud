# Every variable of the sprint is declared here (spec 5.3), including the ones only later tasks use.
# Variables with a public default are not secrets. IDs that must never be public (billing account,
# budget) have no default: they come from infra/terraform.tfvars, which git ignores.
# See terraform.tfvars.example and docs/runbooks/terraform.md.

# --- Project and location --------------------------------------------------------------------

variable "project_id" {
  description = "GCP project that holds every resource."
  type        = string
  default     = "rpg-mesa-prod"
}

variable "region" {
  description = "Region of every regional resource. The Always Free e2-micro and the cost target only hold in us-central1."
  type        = string
  default     = "us-central1"
}

variable "zone" {
  description = "Zone of the database VM and its disks."
  type        = string
  default     = "us-central1-a"
}

variable "domain_name" {
  description = "Public host name mapped to the Cloud Run service (S0-10)."
  type        = string
  default     = "searud.vhmac.com"

  # PUBLIC_URL is built from it as https://<domain_name>. The app compares that value, character by
  # character, with the audience of the deploy workflow's ID token and with the Host header: a scheme,
  # a port, a path or a trailing slash here would lock every deploy out of /internal/live-sessions.
  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$", var.domain_name))
    error_message = "domain_name must be a bare, lowercase host name such as searud.example.com: no scheme, port, path or trailing slash."
  }
}

# --- GitHub (Workload Identity Federation condition, S0-10) ----------------------------------

variable "github_owner" {
  description = "GitHub account that owns the repository."
  type        = string
  default     = "euvhmac"
}

variable "github_repo" {
  description = "GitHub repository name."
  type        = string
  default     = "searud"
}

variable "github_repository_id" {
  description = "Numeric GitHub repository ID. It hardens the WIF condition against a repository that is renamed, transferred or recreated with the same name. See: gh api repos/<owner>/<repo> --jq .id"
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "github_repository_id must be the numeric repository ID (digits only)."
  }
}

# --- Billing and budget (S0-10) --------------------------------------------------------------

variable "billing_account_id" {
  description = "Billing account ID, format XXXXXX-XXXXXX-XXXXXX. Never commit the real value. See: gcloud billing accounts list"
  type        = string

  validation {
    condition     = can(regex("^[0-9A-Za-z]{6}-[0-9A-Za-z]{6}-[0-9A-Za-z]{6}$", var.billing_account_id))
    error_message = "billing_account_id must look like XXXXXX-XXXXXX-XXXXXX (not the full 'billingAccounts/...' name)."
  }
}

variable "budget_id" {
  description = "ID (UUID only) of the budget that already exists, created via gcloud. Terraform imports it (spec 5.9); the variable goes away after the first successful apply (S0-19). See: gcloud billing budgets list --billing-account=<ID>"
  type        = string

  validation {
    condition     = can(regex("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", var.budget_id))
    error_message = "budget_id must be the budget UUID only (not the full 'billingAccounts/.../budgets/...' name)."
  }
}

variable "budget_display_name" {
  description = "Display name of the existing budget, exactly as `gcloud billing budgets describe` shows it, so the import produces no diff."
  type        = string
}

variable "budget_amount_brl" {
  description = "Monthly budget amount in BRL. The budget only alerts; it never cuts billing."
  type        = number
  default     = 150
}

# --- Authentication (S0-10) ------------------------------------------------------------------

variable "google_oauth_client_id" {
  description = "OAuth client ID (not a secret). Leave empty until task S0-09 creates the client in the console."
  type        = string

  validation {
    condition     = var.google_oauth_client_id == "" || endswith(var.google_oauth_client_id, ".apps.googleusercontent.com")
    error_message = "google_oauth_client_id must be empty or end with .apps.googleusercontent.com."
  }
}

variable "auth_open_signup" {
  description = "Opens the login to any Google account with a verified e-mail, without consulting the whitelist (AUTH_OPEN_SIGNUP in the service). false keeps the login restricted to the whitelist. It is a temporary switch: the whitelist stays in the database and applies again when this goes back to false. Changing it creates a new Cloud Run revision of the service. See docs/runbooks/whitelist.md."
  type        = bool
  default     = false
}

# --- Switches --------------------------------------------------------------------------------

variable "enable_startup_probe" {
  description = "Cloud Run startup probe on /readyz (S0-10). Set false in terraform.tfvars only for the bootstrap, while the service still runs the placeholder image (it has no /readyz); after the first deploy (S0-18) set true and apply again. The default is true (final state), so production never runs without a probe unless someone sets false explicitly."
  type        = bool
  default     = true
}

variable "db_deletion_protection" {
  description = "Deletion protection of the database VM (S0-08). Set false deliberately, and only while the VM must be recreated."
  type        = bool
  default     = true
}

variable "postgres_image" {
  description = "Overrides the Postgres image the database VM runs (S0-08). null keeps the default: the official image through the Artifact Registry mirror (spec 3.4). Change it if the pre-check shows a different path."
  type        = string
  default     = null
}
