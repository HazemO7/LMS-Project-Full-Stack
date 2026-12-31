# AWS Infrastructure & Deployment Guide

Production AWS infrastructure, Terraform architecture, IAM/OIDC security model, deployment runbook, CI/CD pipelines, observability, and FinOps controls for **Foundry LMS** (`HazemO7/LMS-Project-Full-Stack`).

> Related docs: [Documentation Hub](./README.md) · [Root README](../README.md) · [System Architecture](./ARCHITECTURE.md) · [Docker Deployment & Operations](./DEPLOYMENT.md) · [Infra Module README](../infra/README.md) · [Security Policy](../SECURITY.md) · [Troubleshooting](./TROUBLESHOOTING.md)

---

## 1. Architecture Overview & Animated Data Flow

Foundry LMS runs on a stateless, private-subnet AWS architecture in **`eu-central-1` (Frankfurt)**, provisioned entirely with modular Terraform (`infra/`) and deployed via keyless **GitHub Actions OIDC** pipelines (zero static AWS access keys in GitHub).

![Foundry LMS — AWS Production Infrastructure & Data Flow](./assets/aws/foundry-lms-aws-infra.gif)

### Architecture at a Glance

| Layer | Production Implementation | Key Configuration |
| :--- | :--- | :--- |
| **Region** | AWS `eu-central-1` (Frankfurt) | 2 Availability Zones (`eu-central-1a`, `eu-central-1b`), colocated with MongoDB Atlas |
| **Edge & SPA Hosting** | Amazon CloudFront (`PriceClass_200`, HTTP/2 & HTTP/3) + Private S3 (`foundry-lms-spa-<account-id>`) | Free default `*.cloudfront.net` TLS cert, OAC (`sigv4`), `spa-rewrite.js` (`cloudfront-js-2.0`), Response Headers Policy (`HSTS`, `CSP-Report-Only`) |
| **API Ingress** | Internal Application Load Balancer (`foundry-lms-alb`) via CloudFront VPC Origin | `internal = true` in private subnets; `alb-sg` allows TCP `80` solely from `CloudFront-VPCOrigins-Service-SG` |
| **Compute** | Amazon ECS on AWS Fargate (`foundry-lms` / `backend`) | `0.25 vCPU` (`256`), `0.5 GB` (`512`), `X86_64`, `assign_public_ip = false`, `readonlyRootFilesystem = true`, Auto Scaling `ecs_min_capacity` (`0`/`1`) → `2` |
| **Media Storage** | Private Amazon S3 (`foundry-lms-media-<account-id>`) + S3 VPC Gateway Endpoint | `STORAGE_DRIVER=s3`, `S3_DELIVERY_MODE=hybrid`, direct presigned `PUT` uploads (`staging/` → `files/`), SSE-S3 `AES256`, TLS-only policy |
| **Database** | MongoDB Atlas (replica set, external to AWS VPC) | Mandatory ACID transactions (`NODE_ENV=production`); egress through Single-AZ NAT Gateway static EIP (`<nat-eip>/32` allowlist) |
| **Email** | Amazon SES (`eu-central-1`) over STARTTLS `:587` | Dedicated bounded IAM SMTP user (`foundry-lms-ses-smtp-user`); out-of-band CLI access key stored only in SSM Parameter Store |
| **IaC & CI/CD** | Terraform (`infra/`, `>= 1.11`, S3 remote state + `use_lockfile = true`) + GitHub Actions OIDC | 3 OIDC roles, 3 bootstrap-owned IAM Permissions Boundaries, TFLint, Checkov, Trivy, two-family ECS deployment, 5 live smoke checks |
| **Observability & FinOps** | CloudWatch Logs (`14`d), 7 alarms, Dashboard (`foundry-lms-prod`), SNS email, AWS Budgets, Cost Anomaly Detection | Structured JSON stdout logs (`LOG_FORMAT=json`, `LOG_TO_FILE=false`), 3 saved Insights queries, `$60.00/mo` alert-only budget |

### Traffic & Data Flow Walkthrough (Steps 1–10)

The numbered steps below correspond directly to the numbered badges and six color-coded legend tracks in the animated diagram above:

| Step | Legend Track | Path | What Happens |
| :---: | :--- | :--- | :--- |
| **1** | **Web & API** | User → Amazon CloudFront → Amazon S3 (SPA) | Browser requests hit CloudFront over HTTPS (`redirect-to-https`). Static SPA routes (`/*`) run the `spa-rewrite.js` viewer-request function and fetch versioned React/Vite assets from the private S3 SPA bucket via Origin Access Control (OAC `sigv4`). |
| **2** | **Web & API** | Amazon CloudFront → Application Load Balancer | Same-origin `/api/*` requests bypass caching (`Managed-CachingDisabled`, `Managed-AllViewer`) and traverse the private **CloudFront VPC Origin** into the Internal ALB (`http-only` `:80`). |
| **3** | **Web & API** | Application Load Balancer → AWS Fargate | The Internal ALB forwards `/api/*` traffic to healthy private-subnet ECS Fargate tasks on port `8000` (health check: `GET /api/health`). |
| **4** | **Media & S3** | User ↔ Amazon S3 (Media) | Uploads bypass CloudFront's `60 s` origin timeout: browsers request a presigned `PUT` ticket from Express, upload directly to `staging/`, and call `/complete` to validate and promote objects into `files/`. Under `S3_DELIVERY_MODE=hybrid`, video and public thumbnail reads redirect (`302`) directly to presigned S3 `GET` URLs. |
| **5** | **Media & S3** | AWS Fargate → S3 VPC Endpoint → Amazon S3 (Media) | Server-side S3 API calls (`HeadObject`, `CopyObject`, `DeleteObject`, `ListObjectsV2` reaping) and proxied reads (PDFs, student `submission` files, non-public images) traverse the free **S3 VPC Gateway Endpoint** (`com.amazonaws.eu-central-1.s3`), staying off the NAT Gateway. |
| **6** | **Multiple** | AWS Fargate → NAT Gateway | All non-S3 outbound traffic from both private subnets (`private-a`, `private-b`) routes through the shared private route table to the Single-AZ Managed NAT Gateway in `public-a`. |
| **7** | **Images & Secrets** | NAT Gateway → Amazon ECR & Systems Manager *(+ S3 VPC Endpoint → ECR)* | On task startup, the ECS execution role pulls container manifests from Amazon ECR (with bulk image layer downloads routed over the S3 VPC Gateway Endpoint) and resolves `SecureString` runtime secrets from AWS Systems Manager Parameter Store (`/lms/prod/*`). |
| **8** | **Logs, Alerts & FinOps** | NAT Gateway → Amazon CloudWatch → Amazon SNS → Operator | Containers stream ISO-8601 JSON logs (`awslogs`) to `/ecs/foundry-lms-backend`. Metric filters and 7 CloudWatch alarms publish alert/recovery notifications to the `foundry-lms-alerts` SNS topic, emailing the operator. |
| **9** | **Email (SES)** | NAT Gateway → Amazon SES → Operator | Password-reset, email-change verification, old-address notice, and staff onboarding emails leave Express over SMTP STARTTLS (`:587`) through `email-smtp.eu-central-1.amazonaws.com` using the verified SES sender identity. |
| **10** | **Database (Atlas)** | NAT Gateway → MongoDB Atlas | Mongoose connects over TLS (`:27017` / SRV) from the NAT Gateway's single static Elastic IP, allowing MongoDB Atlas Network Access to lock down strictly to `<nat-eip>/32`. |

> **Out-of-band account foundations in the diagram:**
> - **Bootstrap** (`infra/bootstrap/`): Provisions the versioned S3 remote Terraform state bucket, the GitHub OIDC identity provider / IAM roles / Permissions Boundaries, and the alert-only **AWS Budgets** monthly cost monitor (emails the operator on threshold breaches).
> - **Cost Anomaly Detection**: Configured in the AWS Billing console to send operator alerts for unexpected spend spikes.

### Key Architectural Decisions

| Decision | Trade-Off & Rationale |
| :--- | :--- |
| **CloudFront VPC Origin + Internal ALB** | Keeps the ALB completely private (no public IPv4 or public ALB exposure) while preserving same-origin `/api/*` for HttpOnly `lms_media` cookies (`SameSite=Lax; Path=/api/files`). The private VPC Origin leg uses HTTP `:80` off the public internet (no custom domain/ACM cert required). |
| **`TRUST_PROXY=2` + `COOKIE_SECURE=true`** | Requests traverse two proxies (`CloudFront → Internal ALB → Express`), so `TRUST_PROXY=2` bounds `X-Forwarded-For` deterministically. Because the private origin hop is HTTP `:80`, `COOKIE_SECURE=true` enforces the `Secure` attribute on `lms_media` cookies. |
| **Private Fargate + Single-AZ NAT EIP + S3 Gateway Endpoint** | Zero public IPs on ALB or ECS workloads (`assign_public_ip = false`). Sharing one private route table across both AZs gives every task the same `<nat-eip>/32` egress IP for Atlas allowlisting while avoiding dual-NAT cost. The S3 Gateway Endpoint keeps media and ECR layer traffic off NAT (`$0.00`). |
| **Direct-to-S3 Presigned Uploads + `hybrid` Delivery** | Eliminates shared POSIX volumes (EFS) and avoids CloudFront's `60 s` read timeout on uploads. `S3_DELIVERY_MODE=hybrid` offloads videos and public thumbnails via `302` presigned `GET` while proxying `submission` files (zero revocation window), PDFs (inline PDF CSP), and non-public images behind Express RBAC. |
| **Two-Family ECS Task Definition Ownership** | Terraform owns `foundry-lms-backend-base` (`skip_destroy = true`); `deploy.yml` always renders from the latest base revision into `foundry-lms-backend` with the immutable `@sha256` image digest and a `com.foundry-lms.base-task-definition` container label. The ECS service ignores `task_definition` and `desired_count` drift, preventing CI/Terraform race conditions. |
| **Keyless OIDC + Bootstrap Permissions Boundaries** | Three separate GitHub OIDC roles isolate PR plan, manual `production` infra apply, and `main` app deploys with zero static AWS keys in GitHub. Three bootstrap-owned IAM Permissions Boundaries cap delegated workload roles/users so Terraform CI cannot escalate privileges. |
| **SSM Parameter Store + Native CloudWatch** | Standard `SecureString` parameters encrypted with `alias/aws/ssm` avoid fixed per-secret KMS/Secrets Manager fees while keeping secrets out of Terraform state and Git. CloudWatch handles JSON logs, alarms, dashboards, and Insights queries natively. |

---

## 2. Network, VPC, Security Groups & Timeout Alignment

### VPC & Subnet Topology (`infra/modules/vpc/main.tf`)

VPC `foundry-lms-vpc` (`10.0.0.0/16`, DNS support & hostnames enabled) spans two Availability Zones in `eu-central-1`. The default security group (`foundry-lms-default-sg-restricted`) is stripped of all rules.

| Subnet | CIDR | AZ | Route Table | Hosted Resources |
| :--- | :--- | :--- | :--- | :--- |
| `foundry-lms-public-a` | `10.0.1.0/24` | `eu-central-1a` | `foundry-lms-public-rt` (`0.0.0.0/0` → IGW) | Single-AZ Managed NAT Gateway (`foundry-lms-nat-gw`) + static EIP (`foundry-lms-nat-eip`) |
| `foundry-lms-public-b` | `10.0.2.0/24` | `eu-central-1b` | `foundry-lms-public-rt` (`0.0.0.0/0` → IGW) | Reserved (no workload resources deployed) |
| `foundry-lms-private-a` | `10.0.11.0/24` | `eu-central-1a` | `foundry-lms-private-rt` (`0.0.0.0/0` → NAT GW; S3 prefix → Gateway Endpoint) | Internal ALB ENI + private ECS Fargate tasks (`assign_public_ip = false`) |
| `foundry-lms-private-b` | `10.0.12.0/24` | `eu-central-1b` | `foundry-lms-private-rt` (`0.0.0.0/0` → NAT GW; S3 prefix → Gateway Endpoint) | Internal ALB ENI + private ECS Fargate tasks (`assign_public_ip = false`) |

All subnets set `map_public_ip_on_launch = false`. The **S3 VPC Gateway Endpoint** (`com.amazonaws.eu-central-1.s3`, `foundry-lms-s3-gateway-endpoint`) attaches to `foundry-lms-private-rt` with the default full-access endpoint policy so both S3 media traffic and ECR S3 layer downloads stay on the AWS private network.

### Security Group Matrix

| Security Group | Direction | Protocol / Port | Source / Destination | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `foundry-lms-default-sg-restricted` | — | — | None | Restricted VPC default security group (no rules) |
| `foundry-lms-alb-sg` | Ingress | TCP `80` | `CloudFront-VPCOrigins-Service-SG` *(root glue rule)* | Accepts traffic solely from the AWS-managed CloudFront VPC Origin security group |
| `foundry-lms-alb-sg` | Egress | TCP `8000` | `foundry-lms-ecs-backend-sg` | Forwards `/api/*` HTTP requests to private ECS Fargate tasks |
| `foundry-lms-ecs-backend-sg` | Ingress | TCP `8000` | `foundry-lms-alb-sg` | Accepts requests exclusively from the Internal ALB |
| `foundry-lms-ecs-backend-sg` | Egress | TCP `443` | `0.0.0.0/0` | HTTPS egress for S3 (via Gateway Endpoint), ECR, SSM, CloudWatch Logs, and Atlas TLS |
| `foundry-lms-ecs-backend-sg` | Egress | TCP `27017` | `0.0.0.0/0` | MongoDB Atlas wire protocol egress via static NAT EIP |
| `foundry-lms-ecs-backend-sg` | Egress | TCP `587` | `0.0.0.0/0` | Amazon SES SMTP STARTTLS egress via NAT Gateway |

### Timeout & Graceful-Drain Alignment

Each timeout layer is strictly ordered from edge to container so upstream timeouts attribute errors cleanly and rolling deployments finish in-flight requests without dropping connections:

| Layer | Setting | Value | Where Configured |
| :--- | :--- | :---: | :--- |
| CloudFront VPC Origin | `origin_read_timeout` | `60 s` | [`infra/modules/frontend_cdn/main.tf`](../infra/modules/frontend_cdn/main.tf) |
| Internal ALB | `idle_timeout` | `65 s` | [`infra/modules/alb/variables.tf`](../infra/modules/alb/variables.tf) |
| Express / Node HTTP Server | `keepAliveTimeout` | `70 s` | [`backend/app.js`](../backend/app.js) |
| Express / Node HTTP Server | `headersTimeout` | `71 s` | [`backend/app.js`](../backend/app.js) |
| Internal ALB Target Group | `deregistration_delay` | `30 s` | [`infra/modules/alb/main.tf`](../infra/modules/alb/main.tf) |
| Express `SIGTERM`/`SIGINT` Handler | `SHUTDOWN_FORCE_EXIT_MS` | `40 s` | [`backend/app.js`](../backend/app.js) (`5 s` drain delay + `server.close()` + Mongoose close) |
| ECS Container Definition | `stopTimeout` | `45 s` | [`infra/modules/ecs/main.tf`](../infra/modules/ecs/main.tf) |

---

## 3. Modular Terraform Architecture (`infra/`)

See [`infra/README.md`](../infra/README.md) for the directory contract, variables, invariants, and local verification commands.

### Bootstrap Stack (`infra/bootstrap/`)

Applied locally once before remote-state operations so production teardown never deletes its own CI/CD roles, state backend, or billing guardrails:

- **S3 remote state bucket** (`foundry-lms-tfstate-<account-id>`): `prevent_destroy = true`, Block Public Access, `BucketOwnerEnforced`, versioning enabled, SSE-S3 `AES256`, `30`-day noncurrent version expiration, `7`-day incomplete multipart abort, and TLS-only bucket policy (`DenyInsecureTransport`).
- **GitHub OIDC identity provider & 3 IAM roles**: `foundry-lms-github-plan-role`, `foundry-lms-github-infra-apply-role`, and `foundry-lms-github-app-deploy-role`.
- **3 bootstrap-owned IAM Permissions Boundaries**: `foundry-lms-ecs-execution-boundary`, `foundry-lms-ecs-task-boundary`, and `foundry-lms-ses-smtp-boundary`.
- **AWS Budgets monthly alert-only budget** (`foundry-lms-monthly-cost-budget`): `$60.00` USD limit with `ACTUAL` and `FORECASTED` email alerts at `$15`, `$30`, `$45`, and `$55` (configurable via variables).

> **State backup:** `infra/bootstrap/` keeps its own local `terraform.tfstate` (gitignored). Back it up securely offline immediately after applying or updating bootstrap resources.

### Production Acyclic Module Graph (`infra/environments/prod/main.tf`)

Production state is stored in `s3://<tfstate-bucket>/prod/terraform.tfstate` (`encrypt = true`, Terraform native S3 lockfile `use_lockfile = true`). Root glue resources in `infra/environments/prod/main.tf` break module cycles cleanly:

```mermaid
flowchart LR
    vpc["vpc"] --> alb["alb"]
    vpc --> frontend_cdn["frontend_cdn"]
    alb --> frontend_cdn
    media_s3["media_s3"] --> frontend_cdn
    frontend_cdn --> glue["root glue<br/>(ALB SG ingress + Media CORS)"]
    vpc --> ecs["ecs"]
    alb --> ecs
    ecr["ecr"] --> ecs
    media_s3 --> ecs
    frontend_cdn --> ecs
    ecs --> obs["observability"]
    alb --> obs
    vpc --> obs
    ses["ses (independent)"]
```

### Reusable Modules (`infra/modules/`)

| Module | Key Resources Provisioned |
| :--- | :--- |
| `vpc` | VPC `10.0.0.0/16`, restricted default SG, IGW, 4 subnets (2 public, 2 private), Single-AZ NAT Gateway + EIP, public/private route tables, S3 VPC Gateway Endpoint, `alb-sg` and `ecs-backend-sg` |
| `ecr` | Repository `foundry-lms-backend` (`IMMUTABLE` tags, `scan_on_push = true`, `AES256`, `force_delete = true`), lifecycle policy (expire untagged > `1` day, retain `15` most recent tagged images) |
| `alb` | Internal ALB (`foundry-lms-alb`, `drop_invalid_header_fields = true`, `idle_timeout = 65`), target group `foundry-lms-backend-tg` (`ip`, HTTP `:8000`, `/api/health` matcher `200`, `interval = 30`, `timeout = 5`, healthy `2` / unhealthy `3`, `deregistration_delay = 30`), HTTP `:80` listener |
| `media_s3` | Private bucket `foundry-lms-media-<account-id>` (unversioned to avoid multiplying video storage costs, Block Public Access, `BucketOwnerEnforced`, `AES256`, `force_destroy = true`), TLS-only policy, lifecycle rules (`staging/` expire `1` day, abort incomplete multipart `1` day) |
| `frontend_cdn` | Private SPA bucket `foundry-lms-spa-<account-id>` (versioned, `7`d noncurrent expiry, delete-marker cleanup, `1`d multipart abort, `AES256`, TLS-only + CloudFront OAC read policy), OAC (`sigv4`), VPC Origin (`alb-api`), `spa-rewrite.js` viewer-request function, Response Headers Policy, CloudFront distribution (`PriceClass_200`, `http2and3`, IPv6) |
| `ecs` | Log group `/ecs/foundry-lms-backend` (`14`d retention), cluster `foundry-lms` (Container Insights disabled), `ecs-execution-role` & `ecs-task-role`, base task definition `foundry-lms-backend-base` (`skip_destroy = true`), private-subnet Fargate service `backend` (circuit breaker + rollback, `ignore_changes = [task_definition, desired_count]`), Application Auto Scaling (`min = var.ecs_min_capacity`, `max = 2`) |
| `ses` | Verified sender identity data lookup (`aws_ses_email_identity`), bounded IAM user `foundry-lms-ses-smtp-user` (`force_destroy = false`), inline `ses:SendRawEmail` policy scoped to sender identity ARN (no `aws_iam_access_key` in Terraform state) |
| `observability` | SNS topic `foundry-lms-alerts` + email subscription, log metric filter `MediaDeletionFailures`, 7 CloudWatch metric alarms, 3 saved Logs Insights query definitions, 7-panel dashboard `foundry-lms-prod` |

**Root glue resources (`infra/environments/prod/main.tf`):**
- `aws_vpc_security_group_ingress_rule.alb_from_cf_vpc_origin`: looks up `CloudFront-VPCOrigins-Service-SG` after VPC Origin creation (`module.frontend_cdn.vpc_origin_ready_vpc_id`) and opens TCP `80` on `alb-sg`.
- `aws_s3_bucket_cors_configuration.media`: allows `PUT`, `GET`, `HEAD` from `[module.frontend_cdn.cloudfront_url]` with headers `content-type`, `range`, `x-amz-server-side-encryption`, exposing `ETag`, `Content-Range`, `Accept-Ranges` (`max_age_seconds = 3600`).

### CloudFront Cache Behaviors & Security Headers

| Path Pattern | Origin | Methods & Caching | Headers / Viewer Function |
| :--- | :--- | :--- | :--- |
| `/api/*` | `alb-api` (VPC Origin, HTTP `:80`, `origin_read_timeout = 60`) | `GET`, `HEAD`, `OPTIONS`, `PUT`, `POST`, `PATCH`, `DELETE`; `Managed-CachingDisabled` + `Managed-AllViewer`; `compress = false` | None (API responses pass through unmodified; `spa-rewrite.js` is not attached) |
| `/*` (default) | `s3-spa` (private S3 via OAC `sigv4`) | `GET`, `HEAD`, `OPTIONS`; custom `foundry-lms-spa-origin-cache-control` policy (min/default TTL `0`, max `31536000`, honors S3 `Cache-Control`, Brotli + Gzip); `compress = true` | `viewer-request`: `spa-rewrite.js` rewrites non-asset paths to `/index.html`. Response headers: `HSTS` (`max-age=31536000; includeSubDomains; preload=false`), `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy-Report-Only` allowing `'self'`, the S3 media origin (`img-src`, `media-src`, `connect-src`), Google Identity Services (`https://accounts.google.com/gsi/*`), Google Fonts, YouTube embeds, and `object-src 'none'`. |

### Production ECS Container Runtime Configuration (`infra/modules/ecs/main.tf`)

The `backend` container runs as non-root `USER node` with `readonlyRootFilesystem = true`, `stopTimeout = 45`, port `8000`, and `awslogs` streaming to `/ecs/foundry-lms-backend`:

**Plain `environment` variables (19):**

| Variable | Value in `ecs/main.tf` | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables prod log level, strict CORS, fail-closed SMTP, and forbids standalone MongoDB fallback |
| `NODE_OPTIONS` | `--max-old-space-size=350` | Caps V8 heap inside the `512 MB` Fargate memory limit to guard against OOM kills |
| `PORT` | `8000` | Express HTTP listen port |
| `TRUST_PROXY` | `2` | Bounded hop count for `CloudFront → Internal ALB → Express` |
| `COOKIE_SECURE` | `true` | Forces `Secure` on the HttpOnly `lms_media` cookie behind private HTTP `:80` VPC Origin |
| `CLIENT_URL` | `module.frontend_cdn.cloudfront_url` | Exact HTTPS origin for CORS allowlist and auth/email links |
| `STORAGE_DRIVER` | `s3` | Direct-to-S3 presigned upload pipeline |
| `AWS_S3_BUCKET` | `module.media_s3.bucket_id` | Target private media bucket |
| `AWS_REGION` | `var.aws_region` (`eu-central-1`) | AWS SDK client region |
| `S3_DELIVERY_MODE` | `hybrid` | `302` redirect for videos & public thumbnails; proxy for PDFs, submissions, and non-public images |
| `S3_PRESIGN_UPLOAD_TTL_SECONDS` | `900` | Presigned PUT lifetime (`15 min`) |
| `S3_PRESIGN_READ_TTL_SECONDS` | `900` | Presigned GET lifetime (`15 min`) |
| `UPLOAD_ROOT` | `/usr/src/app/uploads` | Default env value (unused on disk when `STORAGE_DRIVER=s3`) |
| `LOG_FORMAT` | `json` | Structured ISO-8601 JSON stdout logs without ANSI colors |
| `LOG_TO_FILE` | `false` | Disables rotating file transports for `readonlyRootFilesystem = true` |
| `MONGO_MAX_POOL_SIZE` | `20` | Caps per-task Mongoose connection pool size |
| `SMTP_HOST` | `email-smtp.eu-central-1.amazonaws.com` | Regional Amazon SES SMTP endpoint |
| `SMTP_PORT` | `587` | SMTP STARTTLS port |
| `SMTP_FROM` | `"Foundry LMS" <var.ses_sender_identity>` | Verified SES sender header |

**SSM Parameter Store `secrets` injected at task launch (5):**

- `/lms/prod/DB_URL` → `DB_URL`
- `/lms/prod/JWT_SECRET` → `JWT_SECRET`
- `/lms/prod/SMTP_USER` → `SMTP_USER`
- `/lms/prod/SMTP_PASS` → `SMTP_PASS`
- `/lms/prod/GOOGLE_CLIENT_ID` → `GOOGLE_CLIENT_ID`

### Static Analysis & Policy-as-Code Gates

- **Terraform version:** `>= 1.11` in `.tf` files (`hashicorp/aws >= 5.88, < 6.0`); pinned to **`1.17.3`** in CI.
- **TFLint (`.tflint.hcl`):** `v0.66.0` in CI with `terraform` `recommended` preset and `tflint-ruleset-aws` `0.39.0`.
- **Checkov (`.checkov.yaml`):** `bridgecrew/checkov:3.4.18` (digest-pinned in `infra-ci.yml`). Repo-wide skips cover S3 SSE-S3 AES256 vs KMS CMKs (`CKV_AWS_145`), S3 access logging (`CKV_AWS_18`), cross-region replication (`CKV_AWS_144`), and S3 event notifications (`CKV2_AWS_62`). All other waivers are resource-scoped inline `# checkov:skip=` comments with rationale.

---

## 4. IAM, Keyless OIDC & Secrets Management

### GitHub Actions OIDC Roles (`infra/bootstrap/iam_oidc.tf`)

Federated against `https://token.actions.githubusercontent.com` (`aud = sts.amazonaws.com`):

| IAM Role | Trust `sub` Condition | Key Permissions & Explicit Guardrails |
| :--- | :--- | :--- |
| `foundry-lms-github-plan-role` | `repo:HazemO7/LMS-Project-Full-Stack:pull_request` | `ReadOnlyAccess` with explicit `Deny` on SSM/Secrets Manager/KMS decrypt, CloudWatch log event reads, and `s3:GetObject*` on SPA/media buckets. Used by `infra-ci.yml` (`-lock=false`). |
| `foundry-lms-github-infra-apply-role` | `repo:HazemO7/LMS-Project-Full-Stack:environment:production` | Enumerated network/edge/compute/telemetry/ECR/ECS/logs/alarms/SNS/S3 config actions + `prod/*` state bucket access + bounded `iam:CreateRole`/`PutRolePolicy`/`CreateUser`/`PutUserPolicy` strictly conditioned on the 3 bootstrap Permissions Boundaries. Explicit `Deny` blocks boundary removal, bootstrap IAM changes, `budgets:*`, SSM/Secrets Manager/KMS decrypt, `iam:DeleteRole`, `ecs:RunTask`/`ExecuteCommand`, log reads/deletion, bucket deletion, and media object reads. |
| `foundry-lms-github-app-deploy-role` | `repo:HazemO7/LMS-Project-Full-Stack:ref:refs/heads/main` | ECR push/describe on `foundry-lms-backend`, S3 `ListBucket`/object R/W/delete on SPA bucket only, `ecs:DescribeTaskDefinition`/`RegisterTaskDefinition`, `ecs:UpdateService`/`DescribeServices` on `backend`, and `iam:PassRole` on the two ECS roles to `ecs-tasks.amazonaws.com`. |

### Workload Identities & Bootstrap Permissions Boundaries

| Identity | Trust / Owner | Boundary Policy (`infra/bootstrap/iam_oidc.tf`) | Effective Scope |
| :--- | :--- | :--- | :--- |
| `foundry-lms-ecs-execution-role` | `ecs-tasks.amazonaws.com` (`aws:SourceAccount` + `aws:SourceArn` conditions) | `foundry-lms-ecs-execution-boundary` | ECR auth/pull on `foundry-lms-backend`, CloudWatch Logs stream/write on `/ecs/foundry-lms-backend:*`, `ssm:GetParameter(s)` on `/lms/prod/*`, and `kms:Decrypt` on `alias/aws/ssm` with `kms:ViaService = ssm.eu-central-1.amazonaws.com` |
| `foundry-lms-ecs-task-role` | `ecs-tasks.amazonaws.com` (`aws:SourceAccount` + `aws:SourceArn` conditions) | `foundry-lms-ecs-task-boundary` | `s3:ListBucket` on media bucket (allows `404` instead of `403` on missing keys) and `PutObject`/`GetObject`/`DeleteObject`/`AbortMultipartUpload` on `staging/*` and `files/*` |
| `foundry-lms-ses-smtp-user` | Out-of-band CLI IAM access key (`force_destroy = false`) | `foundry-lms-ses-smtp-boundary` | `ses:SendRawEmail` scoped to the verified SES sender identity ARN |

> **CI compatibility invariant:** `infra/modules/ecs` and `infra/modules/ses` accept Permissions Boundary ARNs as string variables and use **inline policies only** (`aws_iam_role_policy`, `aws_iam_user_policy`). Do not replace them with `data "aws_iam_policy"` or managed `aws_iam_policy` resources, because `infra-apply-role` intentionally blocks reading bootstrap IAM and lacks `iam:CreatePolicy`.

### SSM Parameter Store (`SecureString`)

All five runtime secrets are created out-of-band in `eu-central-1` as SSM Standard `SecureString` parameters encrypted with AWS-managed `alias/aws/ssm`:

| Parameter Path | ECS Env Name | Source / Notes |
| :--- | :--- | :--- |
| `/lms/prod/DB_URL` | `DB_URL` | MongoDB Atlas replica set SRV URI for the least-privilege application user |
| `/lms/prod/JWT_SECRET` | `JWT_SECRET` | 64-byte CSPRNG random hex string |
| `/lms/prod/SMTP_USER` | `SMTP_USER` | Access Key ID created out-of-band on `foundry-lms-ses-smtp-user` |
| `/lms/prod/SMTP_PASS` | `SMTP_PASS` | Regional (`eu-central-1`) SigV4 SMTP password derived locally from the IAM secret access key |
| `/lms/prod/GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID (used by `GET /api/auth/providers` and `POST /api/auth/google`) |

---

## 5. End-to-End AWS Deployment Process (Runbook)

> **Shell note:** Commands below use **Windows PowerShell 5.1** (`;` chaining) with equivalent patterns for Linux/macOS shells. Replace placeholders (`<account-id>`, `<nat-eip>`, `<cf-domain>.cloudfront.net`, `alerts@example.com`, `sender@example.com`) with your own values.

### Prerequisites

- **AWS CLI v2** configured with a non-root IAM administrator profile
- **Terraform** `>= 1.11` (`1.17.3` matches CI)
- **Docker** (with build support) and **Node.js 22**
- **MongoDB Atlas** cluster (replica set in `eu-central-1` recommended) with a dedicated database user
- **Amazon SES** verified sender email identity in `eu-central-1` (plus verified recipient inbox(es) while in SES Sandbox mode)
- **GitHub repository** access to configure Repository Variables, Environment `production`, and Branch Protection

### Stage 1 — Local Bootstrap (`infra/bootstrap/`)

Run once from the repository root:

```powershell
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply -var="alert_email=alerts@example.com"
terraform -chdir=infra/bootstrap output
```

1. **Back up local state immediately** (`infra/bootstrap/terraform.tfstate`) to encrypted offline storage (it is gitignored).
2. Record the outputs: `tfstate_bucket_name`, `github_plan_role_arn`, `github_infra_apply_role_arn`, and `github_app_deploy_role_arn`.

### Stage 2 — GitHub Actions Configuration

Configure these **16 Repository Variables** under `Settings → Secrets and variables → Actions → Variables`:

| Variable | Example Value | Used By |
| :--- | :--- | :--- |
| `AWS_REGION` | `eu-central-1` | `infra-ci`, `infra-apply`, `deploy` |
| `TF_STATE_BUCKET` | `foundry-lms-tfstate-<account-id>` | `infra-ci`, `infra-apply` |
| `OIDC_PLAN_ROLE_ARN` | `arn:aws:iam::<account-id>:role/foundry-lms-github-plan-role` | `infra-ci` |
| `OIDC_INFRA_APPLY_ROLE_ARN` | `arn:aws:iam::<account-id>:role/foundry-lms-github-infra-apply-role` | `infra-apply` |
| `OIDC_APP_DEPLOY_ROLE_ARN` | `arn:aws:iam::<account-id>:role/foundry-lms-github-app-deploy-role` | `deploy` |
| `ECR_REPOSITORY` | `foundry-lms-backend` | `deploy` |
| `ECS_CLUSTER` | `foundry-lms` | `deploy` |
| `ECS_SERVICE` | `backend` | `deploy` |
| `ECS_BASE_TASK_FAMILY` | `foundry-lms-backend-base` | `deploy` |
| `ECS_TASK_FAMILY` | `foundry-lms-backend` | `deploy` |
| `ECS_CONTAINER_NAME` | `backend` | `deploy` |
| `SPA_BUCKET` | `foundry-lms-spa-<account-id>` | `deploy` |
| `CF_URL` | `https://<cf-domain>.cloudfront.net` | `deploy` (set after Stage 3) |
| `TF_VAR_alert_email` | `alerts@example.com` | `infra-ci`, `infra-apply` (masked in logs) |
| `TF_VAR_ses_sender_identity` | `sender@example.com` | `infra-ci`, `infra-apply` (masked in logs) |
| `TF_VAR_backend_image_tag` | `init-<short-sha>` | `infra-ci`, `infra-apply` |

> Do **not** store a persistent `TF_VAR_ecs_min_capacity` repository variable; pass `ecs_min_capacity` explicitly per `Infra Apply` dispatch (`"0"` or `"1"`).

- **GitHub Environment `production`:** Require manual reviewers and restrict deployment branches to `main` only.
- **Branch Protection on `main`:** Require status checks `Backend Tests`, `Frontend Lint, Build & i18n Parity`, and `build` (do **not** require path-filtered `infra-ci.yml`).
- **Billing Console:** Enable **AWS Cost Anomaly Detection** alerts pointing to your operator email.

### Stage 3 — Initial Production Provisioning (`ecs_min_capacity = 0`)

```powershell
$tfStateBucket = terraform -chdir=infra/bootstrap output -raw tfstate_bucket_name
$initTag = "init-$(git rev-parse --short HEAD)"

terraform -chdir=infra/environments/prod init -backend-config="bucket=$tfStateBucket"
terraform -chdir=infra/environments/prod apply `
  -var="ecs_min_capacity=0" `
  -var="backend_image_tag=$initTag" `
  -var="alert_email=alerts@example.com" `
  -var="ses_sender_identity=sender@example.com"
```

Record `cloudfront_url`, `nat_eip_public_ip`, `spa_bucket_name`, and `ecr_repository_url` from `terraform -chdir=infra/environments/prod output`. Set `CF_URL` and `TF_VAR_backend_image_tag` in GitHub Repository Variables to match.

### Stage 4 — Out-of-Band Secrets, Atlas `/32` Allowlist, Initial Image & Admin Seed

1. **Build and push the initial backend image** reusing the exact `$initTag` from Stage 3:
   ```powershell
   $acct = aws sts get-caller-identity --query Account --output text
   $registry = "$acct.dkr.ecr.eu-central-1.amazonaws.com"
   aws ecr get-login-password --region eu-central-1 | docker login --username AWS --password-stdin $registry
   docker build -t "foundry-lms-backend:$initTag" ./backend
   docker tag "foundry-lms-backend:$initTag" "$registry/foundry-lms-backend:$initTag"
   docker push "$registry/foundry-lms-backend:$initTag"
   ```
2. **Allowlist the NAT EIP in MongoDB Atlas:** Read `terraform -chdir=infra/environments/prod output -raw nat_eip_public_ip` and add `<nat-eip>/32` to **Atlas Network Access** (do not add `0.0.0.0/0`). Use an auto-expiring **Temporary Access List entry** for local workstation access during step 6.
3. **Create the out-of-band SES SMTP IAM key & derive the `eu-central-1` SigV4 SMTP password:**
   ```powershell
   $keyJson = aws iam create-access-key --user-name foundry-lms-ses-smtp-user | ConvertFrom-Json
   $smtpUser = $keyJson.AccessKey.AccessKeyId
   $secret = $keyJson.AccessKey.SecretAccessKey
   function Hmac([byte[]]$k, [string]$m) {
     $h = New-Object System.Security.Cryptography.HMACSHA256 (,$k)
     return $h.ComputeHash([Text.Encoding]::UTF8.GetBytes($m))
   }
   $kSig = Hmac (Hmac (Hmac (Hmac (Hmac ([Text.Encoding]::UTF8.GetBytes("AWS4$secret")) "11111111") "eu-central-1") "ses") "aws4_request") "SendRawEmail"
   $smtpPass = [Convert]::ToBase64String(([byte[]]@(0x04) + $kSig))
   ```
4. **Seed all 5 SSM `SecureString` parameters:**
   ```powershell
   $jwtBytes = New-Object byte[] 64
   [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($jwtBytes)
   $jwtSecret = ([System.BitConverter]::ToString($jwtBytes) -replace '-','').ToLower()

   aws ssm put-parameter --region eu-central-1 --name /lms/prod/DB_URL --type SecureString --overwrite --value 'mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/lms?retryWrites=true&w=majority'
   aws ssm put-parameter --region eu-central-1 --name /lms/prod/JWT_SECRET --type SecureString --overwrite --value $jwtSecret
   aws ssm put-parameter --region eu-central-1 --name /lms/prod/SMTP_USER --type SecureString --overwrite --value $smtpUser
   aws ssm put-parameter --region eu-central-1 --name /lms/prod/SMTP_PASS --type SecureString --overwrite --value $smtpPass
   aws ssm put-parameter --region eu-central-1 --name /lms/prod/GOOGLE_CLIENT_ID --type SecureString --overwrite --value '<google-oauth-web-client-id>'
   ```
5. **Confirm the SNS alert email subscription** from the confirmation email sent to `alerts@example.com`.
6. **Bootstrap the initial `super_admin` locally before first ECS boot** (ensures seeded demo courses bind to `super_admin` and keeps `ADMIN_PASSWORD` out of ECS task definitions):
   ```powershell
   Set-Location backend
   $env:DB_URL = 'mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/lms?retryWrites=true&w=majority'
   $env:ADMIN_NAME = 'Foundry Admin'
   $env:ADMIN_EMAIL = 'admin@example.com'
   $env:ADMIN_PASSWORD = '<strong-unique-password>'
   node scripts/createAdmin.js
   Set-Location ..
   ```
   Remove the temporary workstation IP from Atlas Network Access (or let it expire).

### Stage 5 — Scale Live, Publish SPA & Post-Deploy Hardening

1. **Scale ECS to `1` task and enable the `healthy-targets` alarm:**
   ```powershell
   aws ecs update-service --cluster foundry-lms --service backend --desired-count 1 --region eu-central-1
   terraform -chdir=infra/environments/prod apply `
     -var="ecs_min_capacity=1" `
     -var="backend_image_tag=$initTag" `
     -var="alert_email=alerts@example.com" `
     -var="ses_sender_identity=sender@example.com"
   ```
2. **Build and upload the frontend SPA in exact 3-step cache-control order** (keeping old hashed `assets/` alive without `--delete` prevents 404s for open tabs, and `index.html` uploads last with `no-store`):
   ```powershell
   $spaBucket = terraform -chdir=infra/environments/prod output -raw spa_bucket_name
   Set-Location frontend
   $env:VITE_API_URL = "/api"
   npm ci; npm run build
   aws s3 sync dist/assets/ "s3://$spaBucket/assets/" --cache-control "public, max-age=31536000, immutable"
   aws s3 sync dist/ "s3://$spaBucket/" --exclude "index.html" --exclude "assets/*" --cache-control "public, max-age=300"
   aws s3 cp dist/index.html "s3://$spaBucket/index.html" --cache-control "no-cache, no-store, must-revalidate"
   Set-Location ..
   ```
3. **Verify & harden:** Confirm `https://<cf-domain>.cloudfront.net/courses` (`200`), `/api/health` (`200`), and `/api/health/ready` (`200 {"status":"ready","db":"connected"}`). Sign in, rotate the `super_admin` password in `/profile`, and review `/admin` `PlatformSettings` (`allowPublicRegistration`, upload size caps).

---

## 6. CI/CD Pipeline Architecture & Day-2 Operations

![Foundry LMS — Keyless OIDC DevSecOps CI/CD Pipeline](./assets/aws/foundry-lms-cicd-pipeline.gif)

### Workflow Reference

| Workflow | Trigger / Concurrency | Key Safeguards & Behavior |
| :--- | :--- | :--- |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Push / PR to `main` | Node 22 backend Jest + coverage (`codecov.yml`, flag `backend`), frontend ESLint, unit tests, Vite build, and EN/AR `translations.js` key parity check. |
| [`.github/workflows/docker-image.yml`](../.github/workflows/docker-image.yml) | Push / PR to `main` | Verifies both `backend/Dockerfile` and `frontend/Dockerfile` build cleanly. |
| [`.github/workflows/infra-ci.yml`](../.github/workflows/infra-ci.yml) | PR to `main` touching `infra/**`, `.tflint.hcl`, `.checkov.yaml`, or itself (`infra-ci-<pr>`) | Runs `terraform fmt -check -recursive`, `validate`, TFLint `v0.66.0`, and Checkov `3.4.18`. On same-repo PRs only, assumes `plan-role`, runs `terraform plan -lock=false` with raw stdout suppressed, and updates a sticky PR comment with redacted add/change/replace/destroy counts. |
| [`.github/workflows/infra-apply.yml`](../.github/workflows/infra-apply.yml) | Manual `workflow_dispatch` (`action`: `apply`/`destroy`, `ecs_min_capacity`: `0`/`1`; group `foundry-lms-infra`) | Protected by GitHub Environment **`production`** (Required Reviewers + `main` only). On `apply`, checks whether the live ECS service's `com.foundry-lms.base-task-definition` label matches the latest `foundry-lms-backend-base` revision and flags if a `Deploy App` dispatch is needed. On `destroy`, runs a pre-destroy IAM access-key check on `foundry-lms-ses-smtp-user` before modifying AWS resources and logs ENI recovery guidance if VPC deletion hits `DependencyViolation`. |
| [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | Push to `main` / manual `workflow_dispatch` (optional `desired_count` `0`–`2`; group `foundry-lms-deploy`) | Strictly separated from `foundry-lms-infra`; no `environment:` block so OIDC `sub` stays `ref:refs/heads/main`. **Builds both services every run** with `contents: read` only (Trivy `CRITICAL,HIGH`, `ignore-unfixed: true`). **OIDC deploy:** pushes or resolves immutable `@sha256` digest (re-scans reused digests with Trivy), renders `foundry-lms-backend-base` into `foundry-lms-backend`, waits for `services-stable`, and polls `PRIMARY` `taskDefinition` + `rolloutState == COMPLETED` (`18 x 10 s`). **Frontend:** runs after backend succeeds with 3-step `Cache-Control` order. **Smoke:** checks `/courses` (`200 text/html`), and when effective `desiredCount > 0`, asserts `/api/health/ready` (`200` + `"db":"connected"`), `/api/courses` (`200`), `/api/files/invalid-id` (`400`), and `/api/files/000000000000000000000000` (`404`). |
| [`.github/workflows/release.yml`](../.github/workflows/release.yml) | Push of `v*` tag / manual `workflow_dispatch` | Validates SemVer format, checks idempotency, extracts release notes from [`CHANGELOG.md`](../CHANGELOG.md), and creates a GitHub Release using [`.github/release.yml`](../.github/release.yml) categories. |

### Day-2 Operational Runbooks

- **Adopt a new Terraform base task-definition revision:** After `infra-apply.yml` (`action = apply`) updates `foundry-lms-backend-base` (env vars, secrets, CPU/memory), trigger **Deploy App** (`deploy.yml` via `workflow_dispatch` on `main`). `backend-deploy` always reads the latest base revision and rolls out a new `foundry-lms-backend` revision.
- **Rotate SSM secrets:** Update the target parameter via `aws ssm put-parameter --overwrite` in `eu-central-1`, then force a new ECS deployment (`aws ecs update-service --cluster foundry-lms --service backend --force-new-deployment --region eu-central-1`) or run **Deploy App** so tasks fetch the updated `SecureString` value at startup.
- **Scale task count temporarily:** Dispatch `deploy.yml` with `desired_count` set to `0`, `1`, or `2` (or leave blank to preserve the live count). For persistent minimum capacity changes, run `infra-apply.yml` with `ecs_min_capacity` (`0` or `1`).
- **Clean environment teardown:**
  1. Delete out-of-band SES SMTP access keys locally (CI intentionally lacks `iam:DeleteAccessKey`):
     ```powershell
     aws iam list-access-keys --user-name foundry-lms-ses-smtp-user
     aws iam delete-access-key --user-name foundry-lms-ses-smtp-user --access-key-id <ACCESS_KEY_ID>
     ```
  2. Dispatch **`Infra Apply`** with `action = destroy` and `ecs_min_capacity = 0`.
  3. If VPC deletion reports `DependencyViolation` on `CloudFront-VPCOrigins-Service-SG`, wait **15–30 minutes** for AWS to release the service-managed ENI and re-run `destroy`.
  4. Optionally destroy `infra/bootstrap/` locally only after confirming `prod` is fully torn down and you no longer need remote state, OIDC roles, or budget alerts (`prevent_destroy = true` protects `aws_s3_bucket.tfstate`).

---

## 7. Observability, Alerting & FinOps Controls

### Logging & Custom Metrics

- **Log group:** `/ecs/foundry-lms-backend` (`14`-day retention, ISO-8601 JSON stdout via `LOG_FORMAT=json`, `LOG_TO_FILE=false`).
- **Noise filtering & redaction:** Health probes (`/api/health`, `/api/health/ready`) and `/favicon.ico` are skipped from HTTP logs; `sanitizeUrlForLog` strips query strings and redacts `/reset-password/:token` and `/verify-email/:token`.
- **Log metric filter:** `foundry-lms-media-deletion-failures` counts `"Failed to unlink staged media file"`, `"Media reaper item failed"`, and `"Media reaper cycle failed"` into custom metric `FoundryLMS/Media` / `MediaDeletionFailures`.

### CloudWatch Alarms & Auto Scaling (`infra/modules/observability/main.tf`, `infra/modules/ecs/main.tf`)

All 7 explicit alarms notify `foundry-lms-alerts` (SNS email subscription) on both `ALARM` and `OK` transitions:

| Alarm / Policy | Metric & Threshold | Evaluation Window | Notes |
| :--- | :--- | :--- | :--- |
| `foundry-lms-alb-5xx` | `FILL(Target_5XX,0) + FILL(ELB_5XX,0) >= 5` | `2` of `3` × `60 s` | M-of-N mitigates metric `FILL` delay |
| `foundry-lms-healthy-targets` | `HealthyHostCount < 1` (Minimum) | `2` × `60 s` | `actions_enabled = false` when `ecs_min_capacity == 0` |
| `foundry-lms-ecs-memory-high` | `MemoryUtilization > 85%` | `5` × `60 s` | Guards against `512 MB` Fargate OOM kills |
| `foundry-lms-ecs-cpu-high` | `CPUUtilization > 80%` | `5` × `60 s` | Sustained CPU saturation alert |
| `foundry-lms-nat-errors` | `FILL(ErrorPortAllocation,0) + FILL(PacketsDropCount,0) >= 1` | `1` of `2` × `300 s` | Single-AZ NAT port exhaustion or packet drops |
| `foundry-lms-alb-latency-p95` | `TargetResponseTime` `p95 > 2.0 s` | `5` × `60 s` | API latency degradation alert |
| `foundry-lms-media-deletion-failed` | `FoundryLMS/Media` `MediaDeletionFailures >= 1` | `1` × `900 s` | Flags media unlink/reaper failures |
| `foundry-lms-backend-cpu-scaling` | `ECSServiceAverageCPUUtilization` target `70%` | Auto Scaling (`60 s` out / `300 s` in) | Scales between `ecs_min_capacity` and `2` tasks |
| `foundry-lms-backend-memory-scaling` | `ECSServiceAverageMemoryUtilization` target `75%` | Auto Scaling (`60 s` out / `300 s` in) | Scales between `ecs_min_capacity` and `2` tasks |

### Saved Logs Insights Queries & Dashboard

- **Dashboard:** `foundry-lms-prod` (7 panels: ALB Requests/4xx/5xx, Target Response Time p50/p95, Target Health, ECS CPU & Memory, NAT Gateway Errors & Drops, Media Deletion & Reaper Failures, Recent Backend Error Logs).
- **Saved Queries:**
  - `foundry-lms/request-trace-by-id` — trace a request UUID end-to-end across logs
  - `foundry-lms/api-5xx-error-rate` — 5-minute buckets of HTTP `5xx` responses
  - `foundry-lms/media-reaper-and-errors` — recent reaper, unlink, seeding, and `level = "error"` entries

### FinOps Guardrails

- **AWS Budgets (`infra/bootstrap/budgets.tf`):** Alert-only monthly budget (`$60.00` USD default) emailing `alert_email` for both `ACTUAL` and `FORECASTED` spend at `$15`, `$30`, `$45`, and `$55`.
- **AWS Cost Anomaly Detection:** Enabled in the Billing console to alert on abnormal daily spend patterns.
- **Cost-efficient defaults:** S3 VPC Gateway Endpoint keeps S3/ECR layer downloads off NAT (`$0.00`); Single-AZ NAT avoids dual-NAT overhead; ECS Container Insights is disabled (standard CPU/Memory metrics remain active); `14`-day log retention; unversioned media bucket with `1`-day `staging/` and incomplete multipart cleanup; ECR lifecycle keeps `15` tagged images and expires untagged images after `1` day; SSE-S3 `AES256` avoids per-CMK KMS fees.
