variable "aws_region" {
  description = "AWS region for regional bootstrap resources."
  type        = string
  default     = "eu-central-1"
}

variable "project_name" {
  description = "Resource naming prefix shared across Foundry LMS infrastructure."
  type        = string
  default     = "foundry-lms"
}

variable "github_repository" {
  description = "GitHub repository (owner/name) trusted by the OIDC IAM roles."
  type        = string
  default     = "HazemO7/LMS-Project-Full-Stack"
}

variable "owner" {
  description = "Value applied to the Owner default tag."
  type        = string
  default     = "HazemO7"
}

variable "alert_email" {
  description = "Email address subscribed to AWS Budgets alerts (pass via -var; do not commit)."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.alert_email))
    error_message = "alert_email must be a valid email address."
  }
}

variable "monthly_budget_limit_usd" {
  description = "Monthly AWS Budgets cost limit in USD (alert-only)."
  type        = string
  default     = "60.00"
}

variable "budget_time_period_start" {
  description = "UTC start timestamp (YYYY-MM-DD_HH:MM) for the monthly budget."
  type        = string
  default     = "2026-12-01_00:00"
}

variable "budget_alert_thresholds_usd" {
  description = "Absolute USD thresholds notified for both ACTUAL and FORECASTED spend (max 5 to stay within AWS's 10-notification cap)."
  type        = list(number)
  default     = [15, 30, 45, 55]

  validation {
    condition     = length(var.budget_alert_thresholds_usd) <= 5
    error_message = "AWS Budgets allows at most 10 notifications per budget (2 types x max 5 thresholds)."
  }
}
