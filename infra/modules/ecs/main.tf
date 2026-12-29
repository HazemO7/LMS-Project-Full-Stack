terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.88, < 6.0"
    }
  }
}

data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

# -----------------------------------------------------------------------------
# CloudWatch Log Group (owned here to keep ecs -> observability acyclic)
# -----------------------------------------------------------------------------
resource "aws_cloudwatch_log_group" "backend" {
  # checkov:skip=CKV_AWS_338:14-day retention matches the 37-day credit window and CloudWatch FinOps budget (ADR-11).
  # checkov:skip=CKV_AWS_158:Uses default AWS-managed CloudWatch Logs encryption ($0.00); customer-managed KMS keys are an explicit non-goal.
  name              = "/ecs/${var.project_name}-backend"
  retention_in_days = 14
}

# -----------------------------------------------------------------------------
# ECS Cluster
# -----------------------------------------------------------------------------
resource "aws_ecs_cluster" "this" {
  # checkov:skip=CKV_AWS_65:Container Insights disabled to stay within CloudWatch free tier; standard free ECS CPU/Memory metrics and alarms are configured (ADR-11).
  name = var.project_name

  setting {
    name  = "containerInsights"
    value = "disabled"
  }
}

# -----------------------------------------------------------------------------
# Least-Privilege IAM Roles (Confused-Deputy Trust + Bootstrap Permissions
# Boundaries Passed as Strings + Inline Policies Only for CI Compatibility)
# -----------------------------------------------------------------------------
data "aws_iam_policy_document" "ecs_tasks_trust" {
  statement {
    sid     = "AllowEcsTasksAssumeRole"
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.account_id]
    }

    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:ecs:${var.aws_region}:${var.account_id}:*"]
    }
  }
}

resource "aws_iam_role" "ecs_execution" {
  name                 = "${var.project_name}-ecs-execution-role"
  assume_role_policy   = data.aws_iam_policy_document.ecs_tasks_trust.json
  permissions_boundary = var.ecs_execution_boundary_arn
}

data "aws_iam_policy_document" "ecs_execution" {
  statement {
    sid       = "EcrAuthToken"
    effect    = "Allow"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid    = "EcrPullBackend"
    effect = "Allow"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchGetImage",
    ]
    resources = [var.ecr_repository_arn]
  }

  statement {
    sid    = "CloudWatchLogsWrite"
    effect = "Allow"
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
      "logs:DescribeLogStreams",
    ]
    resources = ["${aws_cloudwatch_log_group.backend.arn}:*"]
  }

  statement {
    sid    = "SsmReadProdParams"
    effect = "Allow"
    actions = [
      "ssm:GetParameters",
      "ssm:GetParameter",
    ]
    resources = ["arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/lms/prod/*"]
  }

  statement {
    sid       = "KmsDecryptSsm"
    effect    = "Allow"
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]

    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["ssm.${var.aws_region}.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "ecs_execution" {
  name   = "ecs-execution-inline-policy"
  role   = aws_iam_role.ecs_execution.id
  policy = data.aws_iam_policy_document.ecs_execution.json
}

resource "aws_iam_role" "ecs_task" {
  name                 = "${var.project_name}-ecs-task-role"
  assume_role_policy   = data.aws_iam_policy_document.ecs_tasks_trust.json
  permissions_boundary = var.ecs_task_boundary_arn
}

data "aws_iam_policy_document" "ecs_task" {
  # Unconditioned s3:ListBucket on the dedicated single-tenant media bucket is
  # required so S3 returns 404 NotFound/NoSuchKey instead of 403 AccessDenied
  # on missing-key HeadObject/GetObject checks (s3StorageAdapter.js).
  statement {
    sid       = "MediaBucketList"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [var.media_bucket_arn]
  }

  statement {
    sid    = "MediaBucketObjects"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:GetObject",
      "s3:DeleteObject",
      "s3:AbortMultipartUpload",
    ]
    resources = [
      "${var.media_bucket_arn}/staging/*",
      "${var.media_bucket_arn}/files/*",
    ]
  }
}

resource "aws_iam_role_policy" "ecs_task" {
  name   = "ecs-task-inline-policy"
  role   = aws_iam_role.ecs_task.id
  policy = data.aws_iam_policy_document.ecs_task.json
}

# -----------------------------------------------------------------------------
# Base ECS Task Definition (Two-Family Ownership: Terraform owns -base with
# skip_destroy = true; deploy.yml renders into foundry-lms-backend + :sha)
# -----------------------------------------------------------------------------
resource "aws_ecs_task_definition" "backend_base" {
  family                   = "${var.project_name}-backend-base"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn
  skip_destroy             = true

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name                   = "backend"
      image                  = "${var.ecr_repository_url}:${var.backend_image_tag}"
      essential              = true
      readonlyRootFilesystem = true
      stopTimeout            = 45

      portMappings = [
        {
          containerPort = var.backend_port
          hostPort      = var.backend_port
          protocol      = "tcp"
        }
      ]

      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "NODE_OPTIONS", value = "--max-old-space-size=350" },
        { name = "PORT", value = tostring(var.backend_port) },
        { name = "TRUST_PROXY", value = "2" },
        { name = "COOKIE_SECURE", value = "true" },
        { name = "CLIENT_URL", value = var.client_url },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "AWS_S3_BUCKET", value = var.media_bucket_id },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "S3_DELIVERY_MODE", value = "hybrid" },
        { name = "S3_PRESIGN_UPLOAD_TTL_SECONDS", value = "900" },
        { name = "S3_PRESIGN_READ_TTL_SECONDS", value = "900" },
        { name = "UPLOAD_ROOT", value = "/usr/src/app/uploads" },
        { name = "LOG_FORMAT", value = "json" },
        { name = "LOG_TO_FILE", value = "false" },
        { name = "MONGO_MAX_POOL_SIZE", value = "20" },
        { name = "SMTP_HOST", value = "email-smtp.${var.aws_region}.amazonaws.com" },
        { name = "SMTP_PORT", value = "587" },
        { name = "SMTP_FROM", value = "\"Foundry LMS\" <${var.ses_sender_identity}>" },
      ]

      secrets = [
        {
          name      = "DB_URL"
          valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/lms/prod/DB_URL"
        },
        {
          name      = "JWT_SECRET"
          valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/lms/prod/JWT_SECRET"
        },
        {
          name      = "SMTP_USER"
          valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/lms/prod/SMTP_USER"
        },
        {
          name      = "SMTP_PASS"
          valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/lms/prod/SMTP_PASS"
        },
        {
          name      = "GOOGLE_CLIENT_ID"
          valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/lms/prod/GOOGLE_CLIENT_ID"
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.backend.name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "ecs"
        }
      }
    }
  ])
}

# -----------------------------------------------------------------------------
# Private-Subnet ECS Fargate Service & Target-Tracking Auto Scaling
# -----------------------------------------------------------------------------
resource "aws_ecs_service" "backend" {
  name                               = "backend"
  cluster                            = aws_ecs_cluster.this.id
  task_definition                    = aws_ecs_task_definition.backend_base.arn
  desired_count                      = 0
  launch_type                        = "FARGATE"
  platform_version                   = "LATEST"
  enable_execute_command             = false
  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.ecs_backend_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = var.target_group_arn
    container_name   = "backend"
    container_port   = var.backend_port
  }

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }

  depends_on = [
    aws_iam_role_policy.ecs_execution,
    aws_iam_role_policy.ecs_task,
  ]
}

resource "aws_appautoscaling_target" "backend" {
  max_capacity       = 2
  min_capacity       = var.ecs_min_capacity
  resource_id        = "service/${aws_ecs_cluster.this.name}/${aws_ecs_service.backend.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "backend_cpu" {
  name               = "${var.project_name}-backend-cpu-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.backend.resource_id
  scalable_dimension = aws_appautoscaling_target.backend.scalable_dimension
  service_namespace  = aws_appautoscaling_target.backend.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }

    target_value       = 70
    scale_in_cooldown  = 300
    scale_out_cooldown = 60
  }
}

resource "aws_appautoscaling_policy" "backend_memory" {
  name               = "${var.project_name}-backend-memory-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.backend.resource_id
  scalable_dimension = aws_appautoscaling_target.backend.scalable_dimension
  service_namespace  = aws_appautoscaling_target.backend.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageMemoryUtilization"
    }

    target_value       = 75
    scale_in_cooldown  = 300
    scale_out_cooldown = 60
  }
}
