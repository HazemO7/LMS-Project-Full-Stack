variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "vpc_id" {
  description = "VPC ID where the target group is created."
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs hosting the Internal ALB."
  type        = list(string)
}

variable "alb_security_group_id" {
  description = "Security group ID attached to the Internal ALB."
  type        = string
}

variable "backend_port" {
  description = "Port on which ECS backend containers listen."
  type        = number
  default     = 8000
}

variable "idle_timeout_seconds" {
  description = "ALB idle timeout in seconds (strictly above CloudFront 60 s read timeout and below Node 70 s keepAliveTimeout)."
  type        = number
  default     = 65
}
