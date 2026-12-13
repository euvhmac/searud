#!/usr/bin/env bash
# Creates the Terraform state bucket. Idempotent. Needs gcloud authenticated as project Owner.
#
# The bucket cannot be managed by Terraform itself (it must exist before `terraform init`), so
# this script is the one-time bootstrap. Run it from Git Bash or Linux: bash infra/scripts/bootstrap-state.sh
# The backend block in versions.tf hardcodes the default bucket name (rpg-mesa-prod-tfstate).
set -euo pipefail
PROJECT_ID="${PROJECT_ID:-rpg-mesa-prod}"
REGION="${REGION:-us-central1}"
BUCKET="${PROJECT_ID}-tfstate"

# APIs that Terraform itself needs before it can manage anything else.
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com \
  iam.googleapis.com storage.googleapis.com --project "${PROJECT_ID}"

if gcloud storage buckets describe "gs://${BUCKET}" --project "${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Bucket gs://${BUCKET} already exists."
else
  gcloud storage buckets create "gs://${BUCKET}" --project "${PROJECT_ID}" --location "${REGION}" \
    --default-storage-class STANDARD --uniform-bucket-level-access --public-access-prevention
fi

# Versioning keeps old state files; the lifecycle rule below keeps only the 20 newest versions.
gcloud storage buckets update "gs://${BUCKET}" --versioning --project "${PROJECT_ID}"

LIFECYCLE="$(mktemp)"
trap 'rm -f "${LIFECYCLE}"' EXIT
cat > "${LIFECYCLE}" <<'JSON'
{"rule":[{"action":{"type":"Delete"},"condition":{"isLive":false,"numNewerVersions":20}}]}
JSON
gcloud storage buckets update "gs://${BUCKET}" --lifecycle-file="${LIFECYCLE}" --project "${PROJECT_ID}"

echo "Next: cd infra && terraform init"
