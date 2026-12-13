#!/usr/bin/env bash
# Smoke test after the deploy (spec 7.4). It runs right after `gcloud run services update` and asks the
# service, through its *.run.app URL, three things:
#   1. GET /health answers the SHA of this deploy as `version`: the new revision, not the old one,
#      is serving (it retries: the traffic can take a moment to move);
#   2. GET /readyz answers 200: the database is reachable through Direct VPC egress. This is what protects
#      the first deploy, when the startup probe is still off (spec 4.2);
#   3. GET <PUBLIC_URL>/health answers the same SHA. Only a WARNING when it does not: a problem of the
#      domain mapping (certificate, propagation) must not turn a healthy deploy red.
# Both /health and /readyz are answered on any host (spec 2.7). Nothing here is secret.
# Not /healthz: the Google front end of Cloud Run reserves some paths ending in `z` and answers /healthz
# with its own 404, so the request never reaches the app. /readyz does reach it (verified in production)
# and is the path of the startup probe, so it stays (see apps/server/src/http/health.ts).
#
# Required environment: PROJECT_ID, REGION, SERVICE, GITHUB_SHA.
# Optional environment: PUBLIC_URL (enables step 3) and the knobs of the loop:
#   SMOKE_ATTEMPTS  how many times to try steps 1 and 2 (default 12)
#   SMOKE_DELAY     seconds between attempts (default 10)
#   SMOKE_MAX_TIME  seconds each request may take (default 30)
# Needs bash, curl, jq and gcloud on the PATH.
set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID is not set}"
: "${REGION:?REGION is not set}"
: "${SERVICE:?SERVICE is not set}"
: "${GITHUB_SHA:?GITHUB_SHA is not set}"
attempts="${SMOKE_ATTEMPTS:-12}"
delay="${SMOKE_DELAY:-10}"
max_time="${SMOKE_MAX_TIME:-30}"

for tool in curl jq gcloud; do
  if ! command -v "${tool}" > /dev/null 2>&1; then
    echo "::error::${tool} is not available on this runner."
    exit 1
  fi
done

# health_version BASE_URL: the `version` that BASE_URL/health reports (nothing when it does not answer).
health_version() {
  curl --silent --max-time "${max_time}" "$1/health" 2> /dev/null | jq -r '.version // empty' 2> /dev/null || true
}

# readyz_status BASE_URL: the HTTP status of BASE_URL/readyz (000 when it does not answer).
readyz_status() {
  curl --silent --output /dev/null --write-out '%{http_code}' --max-time "${max_time}" "$1/readyz" 2> /dev/null || true
}

if ! url="$(gcloud run services describe "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" \
  --format='value(status.url)')" || [ -z "${url}" ]; then
  echo "::error::Could not read the URL of the service ${SERVICE}."
  exit 1
fi

version=""
ready=""
passed=0
for ((attempt = 1; attempt <= attempts; attempt++)); do
  version="$(health_version "${url}")"
  if [ "${version}" = "${GITHUB_SHA}" ]; then
    ready="$(readyz_status "${url}")"
    if [ "${ready}" = "200" ]; then
      passed=1
      break
    fi
    echo "Attempt ${attempt}/${attempts}: /health reports ${GITHUB_SHA}, but /readyz answered ${ready:-nothing}."
  else
    echo "Attempt ${attempt}/${attempts}: /health reports '${version:-nothing}', waiting for ${GITHUB_SHA}."
  fi
  if [ "${attempt}" -lt "${attempts}" ]; then
    sleep "${delay}"
  fi
done

if [ "${passed}" != "1" ]; then
  if [ "${version}" != "${GITHUB_SHA}" ]; then
    echo "::error::${url}/health still reports '${version:-nothing}' after ${attempts} attempts; expected ${GITHUB_SHA}. The new revision is not serving. See docs/runbooks/deploy.md."
  else
    echo "::error::${url} runs ${GITHUB_SHA}, but /readyz answers ${ready:-nothing}: the service cannot reach the database (Direct VPC egress, the database VM or the password). See docs/runbooks/deploy.md."
  fi
  exit 1
fi
echo "Smoke test passed: ${url} runs ${GITHUB_SHA} and is ready."

# The custom domain: a warning at most.
if [ -n "${PUBLIC_URL:-}" ]; then
  public_version="$(health_version "${PUBLIC_URL}")"
  if [ "${public_version}" = "${GITHUB_SHA}" ]; then
    echo "${PUBLIC_URL}/health reports ${GITHUB_SHA} too."
  else
    echo "::warning::${PUBLIC_URL}/health reports '${public_version:-nothing}', not ${GITHUB_SHA}. The run.app URL is healthy, so the deploy stands; check the domain mapping (docs/runbooks/deploy.md)."
  fi
fi
