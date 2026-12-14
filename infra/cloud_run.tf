# Cloud Run (spec 4, DP-08 to DP-11): the `searud` service, the `searud-job` job and the mapping of
# the public domain to the service.
#
# Service and job start with Google's `hello` image (DP-11). The deploy workflow (S0-17) swaps the
# image on every merge, so `ignore_changes` keeps `apply` from putting the placeholder back; Terraform
# owns everything else (identity, network, limits, environment, probe). That proves the domain and
# the Direct VPC egress before the app exists and avoids a cycle between infrastructure and image.
#
# Before the first `apply` (docs/runbooks/terraform.md, section 3.1):
#   - the owner has written a version of searud-oauth-client-secret and of searud-allowed-emails
#     (S0-09). Cloud Run checks that `latest` exists when it creates the revision, and Terraform
#     deliberately never writes those two (secrets.tf);
#   - google_oauth_client_id is set in terraform.tfvars (the precondition below fails fast if not);
#   - the database VM (S0-08) is applied: the app is useless without it, although `apply` itself does
#     not need it to be up.
# The first `apply` runs with enable_startup_probe = false, because the placeholder has no /readyz.
# After the first deploy (S0-18) it is set to true and applied again.

locals {
  placeholder_image = "us-docker.pkg.dev/cloudrun/container/hello"

  # No trailing slash, and nothing else may be added: the app compares the audience (`aud`) of the
  # deploy workflow's ID token with PUBLIC_URL character by character (spec 2.8), and the workflow
  # sends the PUBLIC_URL variable of the GitHub Environment (output github_environment_variables).
  public_url = "https://${var.domain_name}"

  # Postgres connection, in parts (spec 2.1: no URL, so nothing to escape in the password). User and
  # database are the ones the VM creates at its first boot (POSTGRES_USER and POSTGRES_DB, database_vm.tf).
  db_host = google_compute_address.db.address
  db_port = "5432"
  db_name = "searud"
  db_user = "searud"

  # Plain environment variables, exactly the ones apps/server/src/config.ts reads and the image does
  # not already set: the Dockerfile has APP_VERSION, PUBLIC_DIR and MIGRATIONS_DIR, and Cloud Run
  # injects PORT (the name is reserved: never set it here).
  service_env = {
    NODE_ENV         = "production"
    PUBLIC_URL       = local.public_url
    DB_HOST          = local.db_host
    DB_PORT          = local.db_port
    DB_NAME          = local.db_name
    DB_USER          = local.db_user
    GOOGLE_CLIENT_ID = var.google_oauth_client_id # not a secret
    DEPLOY_SA_EMAIL  = google_service_account.deploy.email
    LOG_LEVEL        = "info"
    # "true" or "false", exactly: the app refuses any other text at startup (config.ts). Only the
    # service reads it; the job never checks who may log in.
    AUTH_OPEN_SIGNUP = tostring(var.auth_open_signup)
  }

  # Environment variables read from Secret Manager (NAME => secret id). Always `latest`, so rotating a
  # secret does not need an `apply` (spec 4.4, DP-07); a new instance reads the new value.
  service_secret_env = {
    DB_PASSWORD          = google_secret_manager_secret.db_password.secret_id
    GOOGLE_CLIENT_SECRET = google_secret_manager_secret.oauth_client_secret.secret_id
    COOKIE_SECRET        = google_secret_manager_secret.cookie_secret.secret_id
  }

  # The job gets only what the migrations and the whitelist CLI need (spec 2.1, loadJobConfig): never
  # GOOGLE_*, COOKIE_SECRET or PUBLIC_URL.
  job_env = {
    NODE_ENV = "production"
    DB_HOST  = local.db_host
    DB_PORT  = local.db_port
    DB_NAME  = local.db_name
    DB_USER  = local.db_user
  }
  job_secret_env = {
    DB_PASSWORD    = google_secret_manager_secret.db_password.secret_id
    ALLOWED_EMAILS = google_secret_manager_secret.allowed_emails.secret_id
  }
}

# The web service: SPA, API and WebSocket (spec 4.2).
#
# One instance at most and none while idle (min 0, max 1): five players do not need more, and it
# keeps the cost at zero (spec 9). `max = 1` is not a hard ceiling: during a deploy two revisions
# overlap for a moment, and the app tolerates two processes (stack.md, principle 1).
#
# Request-based billing (`cpu_idle`): CPU is only available while a request or a WebSocket is open,
# so nothing of the business logic may depend on timers between requests. Never set min instances
# to 1 or add anything that pings the service (uptime check, liveness probe): either keeps it awake
# and billing (spec 9.1).
resource "google_cloud_run_v2_service" "searud" {
  name        = "searud"
  location    = var.region
  description = "Searud web app: SPA, API and WebSocket"

  ingress = "INGRESS_TRAFFIC_ALL" # the domain mapping needs it
  # Public app: no IAM check on invoke. The login (session cookie + whitelist) is the protection, and
  # the /internal/* routes check the deploy service account's ID token themselves (spec 4.5, DP-09).
  invoker_iam_disabled = true
  deletion_protection  = true

  template {
    service_account                  = google_service_account.run.email
    timeout                          = "3600s" # the longest Cloud Run allows: a WebSocket is cut at this limit and the client reconnects
    session_affinity                 = true    # best effort: the same browser goes back to the same instance
    execution_environment            = "EXECUTION_ENVIRONMENT_GEN2"
    max_instance_request_concurrency = 80

    scaling {
      min_instance_count = 0 # nothing runs while idle; never raise it (see the note above the resource)
      max_instance_count = 1
    }

    # Direct VPC egress (spec 4.7): only private ranges (the database VM) go through the VPC. The public
    # endpoints the app calls (Google's OIDC discovery and JWKS) leave through Cloud Run's own internet
    # route, so no NAT is needed. Never switch this to ALL_TRAFFIC without a NAT: the app would lose the
    # internet and login would break.
    vpc_access {
      egress = "PRIVATE_RANGES_ONLY"
      network_interfaces {
        network    = google_compute_network.searud.name
        subnetwork = google_compute_subnetwork.run.name
      }
    }

    containers {
      image = local.placeholder_image # the deploy workflow replaces it (see ignore_changes below)

      ports {
        container_port = 8080
      }

      resources {
        limits            = { cpu = "1", memory = "512Mi" }
        cpu_idle          = true # request-based billing
        startup_cpu_boost = true
      }

      # A startup probe only, no liveness probe (DP-08). /readyz runs `select 1`, so it exercises the
      # Direct VPC for real: a revision that cannot reach the database gets no traffic and the deploy
      # fails with the old revision untouched. The placeholder has no /readyz, hence the switch.
      dynamic "startup_probe" {
        for_each = var.enable_startup_probe ? [1] : []
        content {
          http_get {
            path = "/readyz"
            port = 8080
          }
          period_seconds    = 10
          timeout_seconds   = 5
          failure_threshold = 18 # up to 3 minutes: Direct VPC egress can take a minute or more to come up
        }
      }

      dynamic "env" {
        for_each = local.service_env
        content {
          name  = env.key
          value = env.value
        }
      }

      dynamic "env" {
        for_each = local.service_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = env.value
              version = "latest"
            }
          }
        }
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  lifecycle {
    # The image belongs to the deploy workflow; `client` and `client_version` are what `gcloud run
    # services update` writes on every deploy. If the plan after the first deploy still shows
    # differences that only come from gcloud metadata, add them here and say so in the PR (spec 4.3).
    ignore_changes = [template[0].containers[0].image, client, client_version]

    precondition {
      condition     = var.google_oauth_client_id != ""
      error_message = "google_oauth_client_id is empty. Create the OAuth client first (task S0-09) and put its Client ID in infra/terraform.tfvars."
    }
  }

  # Cloud Run checks, when it creates the revision, that each secret has a readable version: the
  # reader bindings and the two versions Terraform writes must exist first. The other two versions are
  # the owner's (S0-09).
  depends_on = [
    google_project_service.enabled,
    google_secret_manager_secret_iam_member.readers,
    google_secret_manager_secret_version.db_password,
    google_secret_manager_secret_version.cookie_secret,
  ]
}

# The job that migrates the schema and syncs the whitelist (spec 4.3, DP-10): same image and same
# network as the service, so the deploy workflow runs `migrate` before it switches the revision
# (spec 7.6), and the owner runs `whitelist sync` through
# `gcloud run jobs execute searud-job --args=whitelist,sync,--prune --wait` (spec 2.5).
resource "google_cloud_run_v2_job" "searud" {
  name                = "searud-job"
  location            = var.region
  deletion_protection = true

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.job.email
      timeout         = "600s"
      max_retries     = 0 # a failed migration fails once and loudly (the default is 3)

      vpc_access {
        egress = "PRIVATE_RANGES_ONLY"
        network_interfaces {
          network    = google_compute_network.searud.name
          subnetwork = google_compute_subnetwork.run.name
        }
      }

      containers {
        image   = local.placeholder_image # the deploy workflow replaces it (see ignore_changes below)
        command = ["node", "dist/job.mjs"]
        args    = ["migrate"] # an execution overrides it: --args=whitelist,sync,--prune

        resources {
          limits = { cpu = "1", memory = "512Mi" }
        }

        dynamic "env" {
          for_each = local.job_env
          content {
            name  = env.key
            value = env.value
          }
        }

        dynamic "env" {
          for_each = local.job_secret_env
          content {
            name = env.key
            value_source {
              secret_key_ref {
                secret  = env.value
                version = "latest"
              }
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [
    google_project_service.enabled,
    google_secret_manager_secret_iam_member.readers,
    google_secret_manager_secret_version.db_password,
  ]
}

# searud.vhmac.com -> the service (spec 4.6, foundation D16). The CNAME `searud` ->
# `ghs.googlehosted.com` already exists at the DNS provider, and vhmac.com is already verified in
# Google; what was missing is this mapping.
#
#   - The verification is per Google account: `apply` must run with the account that verified the
#     domain (`gcloud domains list-user-verified`, risk R03).
#   - Domain mapping is a Preview feature, and Google says it is not recommended for production
#     because of latency. Foundation D20 (firm): use it in S0 and measure TTFB and the WebSocket
#     (S0-10, A8). If it fails, the owner chooses between run.app as the canonical URL and a load
#     balancer (risk R01). The *.run.app URL stays enabled either way.
#   - The service must exist first (route_name); the reference below guarantees it.
resource "google_cloud_run_domain_mapping" "searud" {
  location = var.region
  name     = var.domain_name

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = google_cloud_run_v2_service.searud.name
  }

  # Create waits until the mapping is Ready, which means until the certificate is issued: usually
  # ~15 minutes, up to 24 hours (the provider default of 20 minutes leaves little room). If it still
  # times out, the mapping exists and Google keeps issuing the certificate, but Terraform marks the
  # resource as tainted and the next `apply` would replace it: run
  # `terraform untaint google_cloud_run_domain_mapping.searud` instead (docs/runbooks/terraform.md,
  # section 3.1).
  timeouts {
    create = "30m"
  }
}
