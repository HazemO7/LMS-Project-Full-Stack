output "aws_account_id" {
  description = "AWS account ID targeted by this environment."
  value       = local.account_id
}

output "aws_region" {
  description = "AWS region targeted by this environment."
  value       = var.aws_region
}

# Phase 3 adds CloudFront URL, Distribution ID, ECR URL, S3 SPA/Media bucket names, ECS names, and ALB ARN outputs.
