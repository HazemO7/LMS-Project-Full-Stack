output "tfstate_bucket_name" {
  description = "S3 bucket name storing remote Terraform state for prod."
  value       = aws_s3_bucket.tfstate.id
}

output "tfstate_bucket_arn" {
  description = "ARN of the S3 bucket storing remote Terraform state."
  value       = aws_s3_bucket.tfstate.arn
}

output "github_oidc_provider_arn" {
  description = "ARN of the GitHub Actions IAM OIDC identity provider."
  value       = aws_iam_openid_connect_provider.github.arn
}

output "github_plan_role_arn" {
  description = "ARN of the read-only PR plan IAM role."
  value       = aws_iam_role.github_plan.arn
}

output "github_infra_apply_role_arn" {
  description = "ARN of the production-environment infrastructure apply IAM role."
  value       = aws_iam_role.github_infra_apply.arn
}

output "github_app_deploy_role_arn" {
  description = "ARN of the main-branch application deploy IAM role."
  value       = aws_iam_role.github_app_deploy.arn
}

output "monthly_budget_name" {
  description = "Name of the alert-only AWS Budgets monthly cost budget."
  value       = aws_budgets_budget.monthly_cost.name
}

output "ecs_execution_boundary_arn" {
  description = "ARN of the bootstrap-owned permissions boundary for the ECS execution role."
  value       = aws_iam_policy.ecs_execution_boundary.arn
}

output "ecs_task_boundary_arn" {
  description = "ARN of the bootstrap-owned permissions boundary for the ECS task role."
  value       = aws_iam_policy.ecs_task_boundary.arn
}

output "ses_smtp_boundary_arn" {
  description = "ARN of the bootstrap-owned permissions boundary for the SES SMTP IAM user."
  value       = aws_iam_policy.ses_smtp_boundary.arn
}
