variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "aws_region" {
  description = "AWS region for ECS, CloudWatch Logs, SSM, and SES endpoints."
  type        = string
}

variable "account_id" {
  description = "AWS account ID used for scoped ARN construction and confused-deputy conditions."
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs hosting ECS Fargate tasks (assign_public_ip = false)."
  type        = list(string)
}

variable "ecs_backend_security_group_id" {
  description = "Security group ID attached to ECS Fargate backend tasks."
  type        = string
}

variable "target_group_arn" {
  description = "ARN of the Internal ALB target group forwarding to port 8000."
  type        = string
}

variable "ecr_repository_arn" {
  description = "ARN of the backend ECR repository."
  type        = string
}

variable "ecr_repository_url" {
  description = "URI of the backend ECR repository."
  type        = string
}

variable "backend_image_tag" {
  description = "Immutable ECR image tag referenced by the base task definition."
  type        = string
}

variable "backend_port" {
  description = "Container port exposed by the Express API."
  type        = number
  default     = 8000
}

variable "client_url" {
  description = "Canonical CloudFront HTTPS URL (no trailing slash) injected into CLIENT_URL."
  type        = string
}

variable "media_bucket_id" {
  description = "Name of the private S3 media bucket injected into AWS_S3_BUCKET."
  type        = string
}

variable "media_bucket_arn" {
  description = "ARN of the private S3 media bucket."
  type        = string
}

variable "ses_sender_identity" {
  description = "Verified SES email address injected into SMTP_FROM."
  type        = string
}

variable "ecs_min_capacity" {
  description = "Minimum ECS Fargate task count managed by Application Auto Scaling (0 during bootstrap, 1 when live)."
  type        = number
}

variable "ecs_execution_boundary_arn" {
  description = "Bootstrap-owned IAM permissions boundary ARN string for the ECS execution role."
  type        = string
}

variable "ecs_task_boundary_arn" {
  description = "Bootstrap-owned IAM permissions boundary ARN string for the ECS task role."
  type        = string
}
