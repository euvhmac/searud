# Artifact Registry (spec 3.4 and 5.5, DP-04, DP-15).
#
#   searud     the application images. The deploy workflow pushes `app:<git sha>`; the writer
#              role of the deploy service account arrives with S0-10 (wif.tf).
#   dockerhub  a remote repository that mirrors Docker Hub. The database VM has no external IP
#              and no NAT, so it pulls the Postgres image from us-central1-docker.pkg.dev
#              (reachable through Private Google Access) and the registry fetches it from Docker Hub.

resource "google_artifact_registry_repository" "app" {
  location               = var.region
  repository_id          = "searud"
  format                 = "DOCKER"
  description            = "Searud application images"
  cleanup_policy_dry_run = false

  # When a version matches both a DELETE and a KEEP policy, KEEP wins: the 5 most recent versions
  # (the one in production included) always stay; the rest goes away after 14 days.
  cleanup_policies {
    id     = "delete-untagged"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "604800s" # 7 days
    }
  }
  cleanup_policies {
    id     = "delete-old-tagged"
    action = "DELETE"
    condition {
      tag_state  = "TAGGED"
      older_than = "1209600s" # 14 days
    }
  }
  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }

  depends_on = [google_project_service.enabled]
}

# Image the VM runs (S0-08): <region>-docker.pkg.dev/<project>/dockerhub/<path>/postgres:17.12-trixie.
# Risk R05: the <path> of an official image inside the mirror (`library/postgres` or `postgres`) is
# not documented, so the owner checks it before the VM is applied (spec 3.4) and records the answer
# in var.postgres_image. The mirror pulls anonymously (100 pulls per 6 h per IP, and Google IPs are
# shared): if the quota bites, plan B is a read-only Docker Hub token in `upstream_credentials`.
resource "google_artifact_registry_repository" "dockerhub" {
  location      = var.region
  repository_id = "dockerhub"
  format        = "DOCKER"
  mode          = "REMOTE_REPOSITORY"
  description   = "Docker Hub mirror: the DB VM pulls the Postgres image from here"

  remote_repository_config {
    description = "Docker Hub"
    docker_repository {
      public_repository = "DOCKER_HUB"
    }
  }

  # No cleanup policy on purpose (DP-15): the cached image is the fallback if Docker Hub is down.

  depends_on = [google_project_service.enabled]
}
