terraform {
  required_version = ">= 1.11.0" # write-only attributes need 1.11+ (secrets, S0-07)

  required_providers {
    google = { source = "hashicorp/google", version = "~> 8.12" }
    random = { source = "hashicorp/random", version = "~> 3.9" }
  }

  # The state bucket is NOT managed by Terraform: infra/scripts/bootstrap-state.sh creates it.
  # A backend block cannot use variables, so the bucket name is literal (it is not a secret).
  backend "gcs" {
    bucket = "rpg-mesa-prod-tfstate"
    prefix = "terraform/state"
  }
}
