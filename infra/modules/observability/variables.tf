variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "aws_region" {
  description = "AWS region for CloudWatch Dashboard widgets."
  type        = string
}

variable "alert_email" {
  description = "Email address subscribed to the SNS operational alerts topic."
  type        = string
}

variable "alb_arn_suffix" {
  description = "ALB ARN suffix for AWS/ApplicationELB metric dimensions."
  type        = string
}

variable "target_group_arn_suffix" {
  description = "Target Group ARN suffix for AWS/ApplicationELB metric dimensions."
  type        = string
}

variable "ecs_cluster_name" {
  description = "ECS cluster name for AWS/ECS metric dimensions."
  type        = string
}

variable "ecs_service_name" {
  description = "ECS service name for AWS/ECS metric dimensions."
  type        = string
}

variable "ecs_log_group_name" {
  description = "CloudWatch Logs group name for metric filters, query definitions, and dashboard widgets."
  type        = string
}

variable "ecs_min_capacity" {
  description = "Minimum ECS task count (gates healthy-targets alarm actions_enabled)."
  type        = number
}

variable "nat_gateway_id" {
  description = "ID of the Single-AZ NAT Gateway monitored by the nat-errors alarm and dashboard."
  type        = string
}
