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
  description = "ECR image tag used by the Terraform-owned ECS task definition shape."
  type        = string
}

variable "alert_email" {
  description = "Email address subscribed to CloudWatch/SNS operational alerts."
  type        = string
}

variable "ses_sender_identity" {
  description = "Verified Amazon SES email identity used as SMTP_FROM."
  type        = string
}
