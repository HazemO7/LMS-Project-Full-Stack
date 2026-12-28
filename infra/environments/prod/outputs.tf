output "aws_account_id" {
  description = "AWS account ID targeted by this environment."
  value       = local.account_id
}

output "aws_region" {
  description = "AWS region targeted by this environment."
  value       = var.aws_region
}

output "cloudfront_url" {
  description = "Canonical HTTPS CloudFront URL serving the SPA and /api/*."
  value       = module.frontend_cdn.cloudfront_url
}

output "cloudfront_distribution_id" {
  description = "ID of the production CloudFront distribution."
  value       = module.frontend_cdn.distribution_id
}

output "nat_eip_public_ip" {
  description = "Static public IPv4 address of the Single-AZ NAT Gateway (register <ip>/32 in MongoDB Atlas Network Access)."
  value       = module.vpc.nat_eip_public_ip
}

output "nat_gateway_id" {
  description = "ID of the Single-AZ Managed NAT Gateway."
  value       = module.vpc.nat_gateway_id
}

output "ecr_repository_url" {
  description = "URI of the backend ECR repository."
  value       = module.ecr.repository_url
}

output "ecr_repository_name" {
  description = "Name of the backend ECR repository."
  value       = module.ecr.repository_name
}

output "spa_bucket_name" {
  description = "Name of the private S3 SPA bucket."
  value       = module.frontend_cdn.spa_bucket_id
}

output "media_bucket_name" {
  description = "Name of the private S3 media bucket."
  value       = module.media_s3.bucket_id
}

output "ecs_cluster_name" {
  description = "Name of the production ECS cluster."
  value       = module.ecs.cluster_name
}

output "ecs_service_name" {
  description = "Name of the production ECS backend service."
  value       = module.ecs.service_name
}

output "ecs_base_task_family" {
  description = "Terraform-owned ECS base task definition family rendered by deploy.yml."
  value       = module.ecs.base_task_definition_family
}

output "alb_arn" {
  description = "ARN of the Internal Application Load Balancer."
  value       = module.alb.alb_arn
}

output "ses_smtp_user_name" {
  description = "Name of the bounded IAM user for out-of-band SES SMTP access key creation."
  value       = module.ses.smtp_user_name
}

output "sns_alerts_topic_arn" {
  description = "ARN of the SNS operational alerts topic."
  value       = module.observability.sns_topic_arn
}

output "cloudwatch_dashboard_name" {
  description = "Name of the production CloudWatch Dashboard."
  value       = module.observability.dashboard_name
}
