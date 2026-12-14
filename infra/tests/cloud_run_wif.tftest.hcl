# Offline checks of the S0-10 contract: `terraform -chdir=infra test` (after `init -backend=false`).
#
# Every run is a `plan` against a mocked google provider (random stays real, it is local): nothing reaches Google, no credentials are needed
# and nothing is created, so `prevent_destroy` never gets in the way. The values below are fake.

mock_provider "google" {
  mock_data "google_project" {
    defaults = {
      number = "000000000000"
    }
  }
}

# random stays real: it is local, and mock providers do not support its ephemeral resources (secrets.tf).

variables {
  billing_account_id     = "000000-000000-000000"
  budget_id              = "00000000-0000-0000-0000-000000000000"
  budget_display_name    = "fake-monthly"
  github_repository_id   = "000000000"
  google_oauth_client_id = "000000000000-fake.apps.googleusercontent.com"
  enable_startup_probe   = false
}

override_resource {
  target          = google_service_account.deploy
  override_during = plan
  values = {
    email  = "searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com"
    member = "serviceAccount:searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com"
    name   = "projects/rpg-mesa-prod/serviceAccounts/searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com"
  }
}

override_resource {
  target          = google_artifact_registry_repository.app
  override_during = plan
  values = {
    name = "searud"
  }
}

# A mock provider cannot import: the budget import (budget.tf) is replaced by an override.
override_resource {
  target = google_billing_budget.monthly
}

override_resource {
  target          = google_iam_workload_identity_pool.github
  override_during = plan
  values = {
    name = "projects/000000000000/locations/global/workloadIdentityPools/searud-github"
  }
}

run "wif_admits_only_main_of_this_repo_in_production" {
  command = plan

  assert {
    condition = google_iam_workload_identity_pool_provider.github.attribute_condition == join(" && ", [
      "assertion.repository == 'euvhmac/searud'",
      "assertion.repository_id == '000000000'",
      "assertion.ref == 'refs/heads/main'",
      "assertion.environment == 'production'",
    ])
    error_message = "The WIF condition must require this repository (name and ID), refs/heads/main and the production Environment."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.oidc[0].issuer_uri == "https://token.actions.githubusercontent.com"
    error_message = "The WIF provider must trust only the GitHub Actions OIDC issuer."
  }

  assert {
    condition     = google_service_account_iam_member.deploy_wif.member == "principalSet://iam.googleapis.com/projects/000000000000/locations/global/workloadIdentityPools/searud-github/attribute.repository/euvhmac/searud"
    error_message = "workloadIdentityUser must go only to the principalSet of this repository."
  }

  assert {
    condition     = google_service_account_iam_member.deploy_wif.role == "roles/iam.workloadIdentityUser"
    error_message = "The pool binding must be roles/iam.workloadIdentityUser."
  }
}

run "deploy_sa_has_only_the_roles_of_spec_5_7" {
  command = plan

  assert {
    condition     = google_artifact_registry_repository_iam_member.deploy_writer.role == "roles/artifactregistry.writer" && google_artifact_registry_repository_iam_member.deploy_writer.repository == "searud"
    error_message = "The deploy SA writes only to the app repository."
  }

  assert {
    condition     = google_cloud_run_v2_service_iam_member.deploy_developer.role == "roles/run.developer" && google_cloud_run_v2_job_iam_member.deploy_developer.role == "roles/run.developer"
    error_message = "The deploy SA gets run.developer on the service and the job only (never run.admin)."
  }

  assert {
    condition     = toset(keys(google_service_account_iam_member.deploy_act_as)) == toset(["run", "job"]) && alltrue([for b in google_service_account_iam_member.deploy_act_as : b.role == "roles/iam.serviceAccountUser"])
    error_message = "actAs only on searud-run and searud-job."
  }

  assert {
    condition = alltrue([
      for m in concat(
        [google_artifact_registry_repository_iam_member.deploy_writer.member],
        [google_cloud_run_v2_service_iam_member.deploy_developer.member],
        [google_cloud_run_v2_job_iam_member.deploy_developer.member],
        [for b in google_service_account_iam_member.deploy_act_as : b.member],
      ) : m == "serviceAccount:searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com"
    ])
    error_message = "Every deploy grant goes to searud-deploy and to nobody else."
  }
}

run "service_is_cheap_private_egress_and_public_url_without_slash" {
  command = plan

  assert {
    condition     = google_cloud_run_v2_service.searud.template[0].scaling[0].min_instance_count == 0 && google_cloud_run_v2_service.searud.template[0].scaling[0].max_instance_count == 1
    error_message = "Scaling must be min 0, max 1 (cost)."
  }

  assert {
    condition     = google_cloud_run_v2_service.searud.template[0].vpc_access[0].egress == "PRIVATE_RANGES_ONLY" && google_cloud_run_v2_job.searud.template[0].template[0].vpc_access[0].egress == "PRIVATE_RANGES_ONLY"
    error_message = "Direct VPC egress must be PRIVATE_RANGES_ONLY (there is no NAT)."
  }

  assert {
    condition     = google_cloud_run_v2_service.searud.invoker_iam_disabled == true
    error_message = "The service is public through invoker_iam_disabled (spec 4.5), not through allUsers."
  }

  assert {
    condition     = one([for e in google_cloud_run_v2_service.searud.template[0].containers[0].env : e.value if e.name == "PUBLIC_URL"]) == "https://searud.vhmac.com"
    error_message = "PUBLIC_URL must be https://<domain_name>, without a trailing slash."
  }

  assert {
    condition     = one([for e in google_cloud_run_v2_service.searud.template[0].containers[0].env : e.value if e.name == "DEPLOY_SA_EMAIL"]) == "searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com"
    error_message = "DEPLOY_SA_EMAIL must be the deploy SA, or /internal/live-sessions answers 503."
  }

  assert {
    condition     = one([for e in google_cloud_run_v2_service.searud.template[0].containers[0].env : e.value if e.name == "AUTH_OPEN_SIGNUP"]) == "false"
    error_message = "AUTH_OPEN_SIGNUP must default to the text false: the login stays restricted to the whitelist."
  }

  assert {
    condition     = length([for e in google_cloud_run_v2_job.searud.template[0].template[0].containers[0].env : e.name if e.name == "AUTH_OPEN_SIGNUP"]) == 0
    error_message = "The job must not receive AUTH_OPEN_SIGNUP: only the service decides who may log in."
  }

  assert {
    condition     = one([for e in google_cloud_run_v2_service.searud.template[0].containers[0].env : e.value if e.name == "DB_HOST"]) == "10.20.0.10"
    error_message = "DB_HOST must be the fixed internal IP of the database VM."
  }

  assert {
    condition     = toset([for e in google_cloud_run_v2_service.searud.template[0].containers[0].env : e.name if length(e.value_source) > 0]) == toset(["DB_PASSWORD", "GOOGLE_CLIENT_SECRET", "COOKIE_SECRET"]) && toset([for e in google_cloud_run_v2_job.searud.template[0].template[0].containers[0].env : e.name if length(e.value_source) > 0]) == toset(["DB_PASSWORD", "ALLOWED_EMAILS"])
    error_message = "Secrets must come from Secret Manager: three in the service, two in the job."
  }

  assert {
    condition     = length(google_cloud_run_v2_service.searud.template[0].containers[0].startup_probe) == 0
    error_message = "enable_startup_probe = false must leave the startup probe out (the placeholder has no /readyz)."
  }
}

run "open_signup_switch_reaches_only_the_service_as_the_text_true" {
  command = plan

  variables {
    auth_open_signup = true
  }

  assert {
    condition     = one([for e in google_cloud_run_v2_service.searud.template[0].containers[0].env : e.value if e.name == "AUTH_OPEN_SIGNUP"]) == "true"
    error_message = "auth_open_signup = true must set AUTH_OPEN_SIGNUP to exactly the text true (the app accepts nothing else)."
  }

  assert {
    condition     = length([for e in google_cloud_run_v2_job.searud.template[0].template[0].containers[0].env : e.name if e.name == "AUTH_OPEN_SIGNUP"]) == 0
    error_message = "The job must not receive AUTH_OPEN_SIGNUP."
  }
}

run "probe_switch_adds_readyz" {
  command = plan

  variables {
    enable_startup_probe = true
  }

  assert {
    condition     = google_cloud_run_v2_service.searud.template[0].containers[0].startup_probe[0].http_get[0].path == "/readyz"
    error_message = "enable_startup_probe = true must add the /readyz startup probe."
  }
}

run "domain_name_with_a_trailing_slash_is_refused" {
  command = plan

  variables {
    domain_name = "searud.vhmac.com/"
  }

  expect_failures = [var.domain_name]
}

run "domain_name_with_a_scheme_is_refused" {
  command = plan

  variables {
    domain_name = "https://searud.vhmac.com"
  }

  expect_failures = [var.domain_name]
}

run "empty_oauth_client_id_stops_the_plan" {
  command = plan

  variables {
    google_oauth_client_id = ""
  }

  expect_failures = [google_cloud_run_v2_service.searud]
}
