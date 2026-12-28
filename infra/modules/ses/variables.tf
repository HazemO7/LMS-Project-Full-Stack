variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "ses_sender_identity" {
  description = "Pre-verified Amazon SES email address used as SMTP_FROM."
  type        = string
}

variable "ses_smtp_boundary_arn" {
  description = "Bootstrap-owned IAM permissions boundary ARN string for the SES SMTP IAM user."
  type        = string
}
