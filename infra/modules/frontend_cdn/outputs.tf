output "spa_bucket_id" {
  description = "Name (ID) of the private SPA S3 bucket."
  value       = aws_s3_bucket.spa.id
}

output "spa_bucket_arn" {
  description = "ARN of the private SPA S3 bucket."
  value       = aws_s3_bucket.spa.arn
}

output "distribution_id" {
  description = "ID of the CloudFront distribution."
  value       = aws_cloudfront_distribution.this.id
}

output "distribution_arn" {
  description = "ARN of the CloudFront distribution."
  value       = aws_cloudfront_distribution.this.arn
}

output "distribution_domain_name" {
  description = "Domain name of the CloudFront distribution (without scheme)."
  value       = aws_cloudfront_distribution.this.domain_name
}

output "cloudfront_url" {
  description = "Canonical HTTPS URL of the CloudFront distribution (no trailing slash)."
  value       = "https://${aws_cloudfront_distribution.this.domain_name}"
}

output "vpc_origin_id" {
  description = "ID of the CloudFront VPC Origin."
  value       = aws_cloudfront_vpc_origin.alb.id
}

output "vpc_origin_ready_vpc_id" {
  description = "VPC ID bound strictly to aws_cloudfront_vpc_origin.alb so prod/main.tf defers SG lookup only on VPC Origin create/replace."
  value       = aws_cloudfront_vpc_origin.alb.id != "" ? var.vpc_id : null
}
