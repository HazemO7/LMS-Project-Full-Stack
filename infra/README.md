# AWS Terraform Infrastructure (`infra/`)

## Overview

`infra/` contains the modular Terraform Infrastructure-as-Code stack for **Foundry LMS** in **`eu-central-1` (Frankfurt)**. It separates account-level foundations (`bootstrap/`) from production workload infrastructure (`environments/prod/`) and composes eight reusable modules (`modules/`).

For the animated data-flow diagram, complete deployment runbook, CI/CD workflow reference, and operational procedures, see [`docs/AWS_INFRASTRUCTURE.md`](../docs/AWS_INFRASTRUCTURE.md) and [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).

## Subdirectories & Boundaries

| Path | Role |
| :--- | :--- |
| `bootstrap/` | Local-state account foundation: versioned S3 remote state bucket (`prevent_destroy = true`), GitHub Actions OIDC identity provider, 3 segregated OIDC roles (`plan`, `infra-apply`, `app-deploy`), 3 bootstrap-owned IAM Permissions Boundaries, and alert-only AWS Budgets (`$60.00/mo` default). |
| `environments/prod/` | Root production composition backed by S3 remote state (`prod/terraform.tfstate`, native `use_lockfile = true`). Wires the 8 modules below plus root glue resources for `CloudFront-VPCOrigins-Service-SG` ingress and media bucket CORS. |
| `modules/vpc/` | VPC (`10.0.0.0/16`), restricted default SG, IGW, 2 public & 2 private subnets, Single-AZ NAT Gateway + static EIP, shared private route table, S3 VPC Gateway Endpoint, `alb-sg`, and `ecs-backend-sg`. |
| `modules/ecr/` | Immutable backend ECR repository (`foundry-lms-backend`) with `scan_on_push = true`, `AES256`, and lifecycle policy (expire untagged > `1` day, retain `15` tagged images). |
| `modules/alb/` | Internal Application Load Balancer (`foundry-lms-alb`, `idle_timeout = 65`), target group (`ip`, HTTP `:8000`, `/api/health`, `deregistration_delay = 30`), and HTTP `:80` listener. |
| `modules/media_s3/` | Private unversioned S3 media bucket (`foundry-lms-media-<account-id>`), `AES256`, TLS-only bucket policy, and `staging/` + incomplete multipart `1`-day lifecycle rules. |
| `modules/frontend_cdn/` | Private versioned S3 SPA bucket (`foundry-lms-spa-<account-id>`), CloudFront OAC (`sigv4`), VPC Origin (`alb-api`, `origin_read_timeout = 60`), viewer-request function (`spa-rewrite.js`), Response Headers Policy (`HSTS`, `CSP-Report-Only`), and CloudFront distribution (`PriceClass_200`, `http2and3`). |
| `modules/ecs/` | CloudWatch log group (`/ecs/foundry-lms-backend`, `14`d), ECS cluster (`foundry-lms`), execution & task roles (confused-deputy trust + bootstrap boundaries), base task definition (`foundry-lms-backend-base`, `skip_destroy = true`), private-subnet Fargate service (`0.25 vCPU / 0.5 GB`, circuit breaker + rollback), and CPU/Memory target-tracking Auto Scaling (`max = 2`). |
| `modules/ses/` | Verified SES sender identity lookup, bounded IAM SMTP user (`foundry-lms-ses-smtp-user`, `force_destroy = false`), and inline `ses:SendRawEmail` policy (no access key in Terraform state). |
| `modules/observability/` | SNS topic (`foundry-lms-alerts`) + email subscription, `MediaDeletionFailures` log metric filter, 7 CloudWatch metric alarms, 3 saved Logs Insights queries, and 7-panel dashboard (`foundry-lms-prod`). |

## Interface

- **Terraform & Provider Constraints:** `terraform >= 1.11` (`1.17.3` in CI), `hashicorp/aws >= 5.88, < 6.0`.
- **Remote Backend (`environments/prod/backend.tf`):** S3 key `prod/terraform.tfstate`, region `eu-central-1`, `encrypt = true`, `use_lockfile = true`; supply bucket via `-backend-config="bucket=foundry-lms-tfstate-<account-id>"`.
- **Required Prod Variables (`environments/prod/variables.tf`):**
  - `ecs_min_capacity` (`0` during bootstrap/teardown, `1` when live)
  - `backend_image_tag` (immutable initial ECR tag for `foundry-lms-backend-base`)
  - `alert_email` (SNS alerts recipient; pass via `-var` / masked CI var, never commit)
  - `ses_sender_identity` (verified SES sender email; pass via `-var` / masked CI var, never commit)
- **Key Prod Outputs (`environments/prod/outputs.tf`):** `cloudfront_url`, `cloudfront_distribution_id`, `nat_eip_public_ip`, `nat_gateway_id`, `ecr_repository_url`, `ecr_repository_name`, `spa_bucket_name`, `media_bucket_name`, `ecs_cluster_name`, `ecs_service_name`, `ecs_base_task_family`, `alb_arn`, `ses_smtp_user_name`, `sns_alerts_topic_arn`, `cloudwatch_dashboard_name`.
- **Template:** Copy reference structure from `environments/prod/terraform.tfvars.example` (never commit `*.tfvars` or `*.tfstate*`).

## Invariants

- **Zero public workload IPs:** The ALB is `internal = true` behind CloudFront VPC Origins, and ECS Fargate tasks run in `private-a`/`private-b` with `assign_public_ip = false`.
- **Acyclic module graph:** `CloudFront-VPCOrigins-Service-SG` ALB ingress and media bucket CORS are attached in `environments/prod/main.tf` to prevent module cycles.
- **Two-family ECS task-definition ownership:** Terraform owns `foundry-lms-backend-base` (`skip_destroy = true`); `.github/workflows/deploy.yml` renders into `foundry-lms-backend`, and `aws_ecs_service.backend` ignores `task_definition` and `desired_count` drift.
- **CI IAM compatibility:** Permissions Boundary ARNs are passed into `ecs` and `ses` as string variables (never `data "aws_iam_policy"`), and workload policies remain inline (`aws_iam_role_policy`, `aws_iam_user_policy`) because `foundry-lms-github-infra-apply-role` denies reading bootstrap IAM and omits `iam:CreatePolicy`.
- **Zero secrets in Terraform state:** Database URIs, `JWT_SECRET`, Google OAuth client ID, and SES SMTP credentials are provisioned out-of-band in SSM Parameter Store (`/lms/prod/*`, `SecureString`).
- **Ordered timeouts:** CloudFront `origin_read_timeout` (`60 s`) < ALB `idle_timeout` (`65 s`) < Express `keepAliveTimeout` (`70 s`) < `headersTimeout` (`71 s`); ALB `deregistration_delay` (`30 s`) and Express force-exit (`40 s`) sit below ECS `stopTimeout` (`45 s`).

## Side Effects

- Provisions and modifies AWS account resources in `eu-central-1` (and global IAM/CloudFront resources).
- Reads/writes remote Terraform state and S3 lockfiles in `foundry-lms-tfstate-<account-id>` (`environments/prod/`) or local state (`bootstrap/`).
- Automated PR plans (`infra-ci.yml`) run read-only with `-lock=false` and suppress raw plan output; applies and destroys execute only via manual `infra-apply.yml` dispatch gated by GitHub Environment `production` (`main` only).

## Verification

Matches [`.github/workflows/infra-ci.yml`](../.github/workflows/infra-ci.yml):

```bash
# Formatting & syntax validation
terraform fmt -check -recursive infra/
terraform -chdir=infra/bootstrap init -backend=false -input=false
terraform -chdir=infra/bootstrap validate
terraform -chdir=infra/environments/prod init -backend=false -input=false
terraform -chdir=infra/environments/prod validate

# Static linting (.tflint.hcl)
tflint --init --config "${PWD}/.tflint.hcl"
tflint --config "${PWD}/.tflint.hcl" --recursive --chdir=infra

# Security scanning (.checkov.yaml)
docker run --rm -v "${PWD}:/tf:ro" -w /tf bridgecrew/checkov:3.4.18 --config-file /tf/.checkov.yaml
```
