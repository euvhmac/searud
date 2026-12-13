# Budget alert (spec 5.9, foundation D14, risk R18).
#
# The monthly alert already exists: it was created with gcloud when the project was born. Terraform
# adopts it with an `import` block instead of creating a second one, and the HCL below mirrors what
# exists (docs/runbooks/terraform.md, section 4). The first `plan` must show this resource as
# "will be imported" with NO attribute to change; if it shows a difference, do not apply it until the
# difference is understood (usually budget_display_name in terraform.tfvars is not exactly what
# `gcloud billing budgets describe` shows).
#
# The budget only alerts: it never cuts billing (R18). Whoever reacts to the e-mail is the owner.
#
# After the first successful `apply` the `import` block and the budget_id variable leave the code
# (cleanup in S0-19); the real budget_id lives only in terraform.tfvars, which git ignores.
# `data.google_project.this` is declared in apis.tf.
import {
  to = google_billing_budget.monthly
  id = "billingAccounts/${var.billing_account_id}/budgets/${var.budget_id}"
}

resource "google_billing_budget" "monthly" {
  billing_account = var.billing_account_id
  display_name    = var.budget_display_name

  # Spelled out even where the provider has a default, so the HCL shows what the existing budget does:
  # this project only, the calendar month, every credit counted.
  budget_filter {
    projects               = ["projects/${data.google_project.this.number}"]
    calendar_period        = "MONTH"
    credit_types_treatment = "INCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      currency_code = "BRL"
      units         = tostring(var.budget_amount_brl)
    }
  }

  # The order is the order of the existing budget (a list: a different order is a diff). Without an
  # `all_updates_rule` the e-mails go to the billing administrators, as they do today.
  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "FORECASTED_SPEND"
  }

  depends_on = [google_project_service.enabled]
}
