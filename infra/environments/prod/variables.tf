variable "aws_region" {
  description = "AWS region for Foundry LMS production infrastructure."
  type        = string
  default     = "eu-central-1"
}

variable "project_name" {
  description = "Resource naming prefix shared across Foundry LMS infrastructure."
  type        = string
  default     = "foundry-lms"
}

variable "owner" {
  description = "Value applied to the Owner default tag."
  type        = string
  default     = "HazemO7"
}

variable "ecs_min_capacity" {
  description = "Minimum ECS Fargate task count (0 during initial base apply, 1 when live)."
  type        = number

  validation {
    condition     = contains([0, 1], var.ecs_min_capacity)
    error_message = "ecs_min_capacity must be either 0 or 1."
  }
}

variable "backend_image_tag" {
  description = "Immutable ECR image tag used by the Terraform-owned base ECS task definition."
  type        = string

  validation {
    condition     = length(trimspace(var.backend_image_tag)) > 0
    error_message = "backend_image_tag must not be empty."
  }
}

variable "alert_email" {
  description = "Email address subscribed to CloudWatch/SNS operational alerts (pass via -var; do not commit)."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.alert_email))
    error_message = "alert_email must be a valid email address."
  }
}

variable "ses_sender_identity" {
  description = "Verified Amazon SES email identity used as SMTP_FROM (pass via -var; do not commit)."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.ses_sender_identity))
    error_message = "ses_sender_identity must be a valid email address."
  }
}
