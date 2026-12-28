output "bucket_id" {
  description = "Name (ID) of the private S3 media bucket."
  value       = aws_s3_bucket.media.id
}

output "bucket_arn" {
  description = "ARN of the private S3 media bucket."
  value       = aws_s3_bucket.media.arn
}

output "bucket_regional_domain_name" {
  description = "Regional S3 domain name used in CloudFront CSP directives for direct uploads and hybrid delivery."
  value       = aws_s3_bucket.media.bucket_regional_domain_name
}
