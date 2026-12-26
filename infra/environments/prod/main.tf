data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
}

# Phase 3 populates the acyclic module graph here:
# vpc -> alb -> media_s3 -> frontend_cdn -> (alb-sg ingress & media CORS glue) -> ecs -> observability
# Phase 3 ecs and ses modules must attach the bootstrap-owned permissions boundary ARNs
# (foundry-lms-ecs-execution-boundary, foundry-lms-ecs-task-boundary, foundry-lms-ses-smtp-boundary)
# when creating the ECS roles and SES SMTP IAM user.
