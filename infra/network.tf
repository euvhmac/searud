# Network of the database VM and of Cloud Run (spec 3.2, DP-02).
#
# Deliberately absent: Cloud NAT, Serverless VPC Access connector, external IPs and extra routes.
# The VM has no external IP and reaches Google (Artifact Registry, Secret Manager, Cloud Storage)
# only through Private Google Access. A custom-mode VPC has no default ingress rules, so anything
# not allowed below is denied.
#
# This is not the `default` network: enabling Compute may have created that one, with open firewall
# rules (SSH, RDP, ICMP from anywhere). Searud does not use it and nothing here touches it.
# Deleting it is the owner's decision (docs/runbooks/terraform.md, section 2.6).

resource "google_compute_network" "searud" {
  name                    = "searud"
  description             = "Searud: database VM and Cloud Run Direct VPC egress"
  auto_create_subnetworks = false

  depends_on = [google_project_service.enabled]
}

resource "google_compute_subnetwork" "db" {
  name                     = "searud-db"
  region                   = var.region
  network                  = google_compute_network.searud.id
  ip_cidr_range            = "10.20.0.0/28"
  private_ip_google_access = true # the DB VM has no external IP
}

resource "google_compute_subnetwork" "run" {
  name          = "searud-run"
  region        = var.region
  network       = google_compute_network.searud.id
  ip_cidr_range = "10.20.1.0/26" # Direct VPC egress needs /26 or larger (spec 4.7)
}

# Fixed internal IP of the database VM (S0-08): Cloud Run reaches Postgres at 10.20.0.10:5432.
resource "google_compute_address" "db" {
  name         = "searud-db-ip"
  region       = var.region
  subnetwork   = google_compute_subnetwork.db.id
  address_type = "INTERNAL"
  address      = "10.20.0.10"
}

# SSH to the VM only through IAP TCP forwarding: gcloud compute ssh --tunnel-through-iap.
resource "google_compute_firewall" "iap_ssh" {
  name          = "searud-allow-iap-ssh"
  description   = "SSH to the database VM, only from IAP TCP forwarding"
  network       = google_compute_network.searud.name
  direction     = "INGRESS"
  source_ranges = ["35.235.240.0/20"] # IAP TCP forwarding
  target_tags   = ["searud-db"]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

# Postgres only from the Cloud Run subnet. Cloud Run IPs are ephemeral and network tags do not work
# as the source of an ingress rule coming from Cloud Run, so the source is the whole subnet (spec 3.2).
resource "google_compute_firewall" "run_to_db" {
  name          = "searud-allow-run-to-db"
  description   = "Postgres on the database VM, only from the Cloud Run subnet"
  network       = google_compute_network.searud.name
  direction     = "INGRESS"
  source_ranges = [google_compute_subnetwork.run.ip_cidr_range]
  target_tags   = ["searud-db"]

  allow {
    protocol = "tcp"
    ports    = ["5432"]
  }
}
