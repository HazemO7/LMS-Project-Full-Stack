variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "vpc_id" {
  description = "VPC ID exported through vpc_origin_ready_vpc_id once the CloudFront VPC Origin exists."
  type        = string
}

variable "spa_bucket_name" {
  description = "Globally unique name for the private SPA S3 bucket (foundry-lms-spa-<account-id>)."
  type        = string
}

variable "alb_arn" {
  description = "ARN of the Internal ALB registered behind the CloudFront VPC Origin."
  type        = string
}

variable "alb_dns_name" {
  description = "DNS name of the Internal ALB used as the /api/* CloudFront origin."
  type        = string
}

variable "media_bucket_regional_domain_name" {
  description = "Regional S3 domain name of the private media bucket allowed in CSP img-src/media-src/connect-src."
  type        = string
}
