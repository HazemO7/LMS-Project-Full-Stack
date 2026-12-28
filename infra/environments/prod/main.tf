data "aws_caller_identity" "current" {}

locals {
  account_id                 = data.aws_caller_identity.current.account_id
  spa_bucket_name            = "${var.project_name}-spa-${local.account_id}"
  media_bucket_name          = "${var.project_name}-media-${local.account_id}"
  ecs_execution_boundary_arn = "arn:aws:iam::${local.account_id}:policy/${var.project_name}-ecs-execution-boundary"
  ecs_task_boundary_arn      = "arn:aws:iam::${local.account_id}:policy/${var.project_name}-ecs-task-boundary"
  ses_smtp_boundary_arn      = "arn:aws:iam::${local.account_id}:policy/${var.project_name}-ses-smtp-boundary"
}

# -----------------------------------------------------------------------------
# Acyclic Module Graph:
# vpc -> alb -> media_s3 -> frontend_cdn -> (alb-sg ingress & media CORS glue)
#     -> ecs -> observability (+ independent ecr & ses)
# -----------------------------------------------------------------------------
module "vpc" {
  source = "../../modules/vpc"

  project_name = var.project_name
  aws_region   = var.aws_region
}

module "ecr" {
  source = "../../modules/ecr"

  project_name = var.project_name
}

module "alb" {
  source = "../../modules/alb"

  project_name          = var.project_name
  vpc_id                = module.vpc.vpc_id
  private_subnet_ids    = module.vpc.private_subnet_ids
  alb_security_group_id = module.vpc.alb_security_group_id
}

module "media_s3" {
  source = "../../modules/media_s3"

  bucket_name = local.media_bucket_name
}

module "frontend_cdn" {
  source = "../../modules/frontend_cdn"

  project_name                      = var.project_name
  vpc_id                            = module.vpc.vpc_id
  spa_bucket_name                   = local.spa_bucket_name
  alb_arn                           = module.alb.alb_arn
  alb_dns_name                      = module.alb.alb_dns_name
  media_bucket_regional_domain_name = module.media_s3.bucket_regional_domain_name
}

# -----------------------------------------------------------------------------
# Root Glue Resources (breaks module cycles & avoids ForceNew SG churn)
# -----------------------------------------------------------------------------
data "aws_security_group" "cf_vpc_origin" {
  name   = "CloudFront-VPCOrigins-Service-SG"
  vpc_id = module.frontend_cdn.vpc_origin_ready_vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "alb_from_cf_vpc_origin" {
  # checkov:skip=CKV_AWS_260:False positive; rule uses referenced_security_group_id (CloudFront-VPCOrigins-Service-SG) with no 0.0.0.0/0 CIDR.
  security_group_id            = module.vpc.alb_security_group_id
  description                  = "Allow HTTP traffic from AWS-managed CloudFront VPC Origins security group only."
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
  referenced_security_group_id = data.aws_security_group.cf_vpc_origin.id
}

resource "aws_s3_bucket_cors_configuration" "media" {
  bucket = module.media_s3.bucket_id

  cors_rule {
    allowed_headers = ["content-type", "range", "x-amz-server-side-encryption"]
    allowed_methods = ["PUT", "GET", "HEAD"]
    allowed_origins = [module.frontend_cdn.cloudfront_url]
    expose_headers  = ["ETag", "Content-Range", "Accept-Ranges"]
    max_age_seconds = 3600
  }
}

module "ecs" {
  source = "../../modules/ecs"

  project_name                  = var.project_name
  aws_region                    = var.aws_region
  account_id                    = local.account_id
  private_subnet_ids            = module.vpc.private_subnet_ids
  ecs_backend_security_group_id = module.vpc.ecs_backend_security_group_id
  target_group_arn              = module.alb.target_group_arn
  ecr_repository_arn            = module.ecr.repository_arn
  ecr_repository_url            = module.ecr.repository_url
  backend_image_tag             = var.backend_image_tag
  client_url                    = module.frontend_cdn.cloudfront_url
  media_bucket_id               = module.media_s3.bucket_id
  media_bucket_arn              = module.media_s3.bucket_arn
  ses_sender_identity           = var.ses_sender_identity
  ecs_min_capacity              = var.ecs_min_capacity
  ecs_execution_boundary_arn    = local.ecs_execution_boundary_arn
  ecs_task_boundary_arn         = local.ecs_task_boundary_arn
}

module "ses" {
  source = "../../modules/ses"

  project_name          = var.project_name
  ses_sender_identity   = var.ses_sender_identity
  ses_smtp_boundary_arn = local.ses_smtp_boundary_arn
}

module "observability" {
  source = "../../modules/observability"

  project_name            = var.project_name
  aws_region              = var.aws_region
  alert_email             = var.alert_email
  alb_arn_suffix          = module.alb.alb_arn_suffix
  target_group_arn_suffix = module.alb.target_group_arn_suffix
  ecs_cluster_name        = module.ecs.cluster_name
  ecs_service_name        = module.ecs.service_name
  ecs_log_group_name      = module.ecs.log_group_name
  ecs_min_capacity        = var.ecs_min_capacity
  nat_gateway_id          = module.vpc.nat_gateway_id
}
