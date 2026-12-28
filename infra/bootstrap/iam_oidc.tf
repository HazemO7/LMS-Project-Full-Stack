data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

locals {
  ecs_execution_role_arn    = "arn:aws:iam::${local.account_id}:role/${var.project_name}-ecs-execution-role"
  ecs_task_role_arn         = "arn:aws:iam::${local.account_id}:role/${var.project_name}-ecs-task-role"
  ses_smtp_user_arn         = "arn:aws:iam::${local.account_id}:user/${var.project_name}-ses-smtp-user"
  github_plan_role_arn      = "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-plan-role"
  github_infra_apply_arn    = "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-infra-apply-role"
  github_app_deploy_arn     = "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-app-deploy-role"
  backend_ecr_repo_arn      = "arn:aws:ecr:${var.aws_region}:${local.account_id}:repository/${var.project_name}-backend"
  backend_ecs_service_arn   = "arn:aws:ecs:${var.aws_region}:${local.account_id}:service/${var.project_name}/backend"
  ecs_log_group_arn         = "arn:aws:logs:${var.aws_region}:${local.account_id}:log-group:/ecs/${var.project_name}-backend:*"
  ssm_prod_params_arn       = "arn:aws:ssm:${var.aws_region}:${local.account_id}:parameter/lms/prod/*"
  ses_identities_arn        = "arn:aws:ses:${var.aws_region}:${local.account_id}:identity/*"
  spa_bucket_arn            = "arn:aws:s3:::${local.spa_bucket_name}"
  media_bucket_arn          = "arn:aws:s3:::${local.media_bucket_name}"
  tfstate_bucket_arn_static = "arn:aws:s3:::${local.tfstate_bucket_name}"
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

# -----------------------------------------------------------------------------
# Role 1: Pull Request Read-Only Plan Role (infra-ci.yml, -lock=false)
# -----------------------------------------------------------------------------
data "aws_iam_policy_document" "github_plan_trust" {
  statement {
    sid     = "GitHubActionsPullRequestOidc"
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:pull_request"]
    }
  }
}

resource "aws_iam_role" "github_plan" {
  name               = "${var.project_name}-github-plan-role"
  assume_role_policy = data.aws_iam_policy_document.github_plan_trust.json
}

resource "aws_iam_role_policy_attachment" "github_plan_readonly" {
  role       = aws_iam_role.github_plan.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

data "aws_iam_policy_document" "github_plan_deny_sensitive" {
  statement {
    sid    = "DenySensitiveSecrets"
    effect = "Deny"
    actions = [
      "ssm:GetParameter*",
      "secretsmanager:GetSecretValue",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "DenyAppBucketObjects"
    effect = "Deny"
    actions = [
      "s3:GetObject*",
    ]
    resources = [
      "${local.spa_bucket_arn}/*",
      "${local.media_bucket_arn}/*",
    ]
  }
}

resource "aws_iam_role_policy" "github_plan_deny_sensitive" {
  name   = "deny-sensitive-reads"
  role   = aws_iam_role.github_plan.id
  policy = data.aws_iam_policy_document.github_plan_deny_sensitive.json
}

# -----------------------------------------------------------------------------
# Bootstrap-Owned Permissions Boundaries for Delegated Workload Identities
# -----------------------------------------------------------------------------
data "aws_iam_policy_document" "ecs_execution_boundary" {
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
    resources = [local.backend_ecr_repo_arn]
  }

  statement {
    sid    = "CloudWatchLogsWrite"
    effect = "Allow"
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
      "logs:DescribeLogStreams",
    ]
    resources = [local.ecs_log_group_arn]
  }

  statement {
    sid    = "SsmReadProdParams"
    effect = "Allow"
    actions = [
      "ssm:GetParameters",
      "ssm:GetParameter",
    ]
    resources = [local.ssm_prod_params_arn]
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

resource "aws_iam_policy" "ecs_execution_boundary" {
  name        = "${var.project_name}-ecs-execution-boundary"
  description = "Bootstrap-owned permissions boundary ceiling for Foundry LMS ECS execution role."
  policy      = data.aws_iam_policy_document.ecs_execution_boundary.json
}

data "aws_iam_policy_document" "ecs_task_boundary" {
  statement {
    sid       = "MediaBucketList"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [local.media_bucket_arn]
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
      "${local.media_bucket_arn}/staging/*",
      "${local.media_bucket_arn}/files/*",
    ]
  }
}

resource "aws_iam_policy" "ecs_task_boundary" {
  name        = "${var.project_name}-ecs-task-boundary"
  description = "Bootstrap-owned permissions boundary ceiling for Foundry LMS ECS task role."
  policy      = data.aws_iam_policy_document.ecs_task_boundary.json
}

data "aws_iam_policy_document" "ses_smtp_boundary" {
  statement {
    sid       = "SesSendRawEmail"
    effect    = "Allow"
    actions   = ["ses:SendRawEmail"]
    resources = [local.ses_identities_arn]
  }
}

resource "aws_iam_policy" "ses_smtp_boundary" {
  name        = "${var.project_name}-ses-smtp-boundary"
  description = "Bootstrap-owned permissions boundary ceiling for Foundry LMS SES SMTP IAM user."
  policy      = data.aws_iam_policy_document.ses_smtp_boundary.json
}

# -----------------------------------------------------------------------------
# Role 2: Manual Production Environment Infra Apply Role (infra-apply.yml)
# All delegated IAM role/user mutations are bounded by the bootstrap-owned
# iam:PermissionsBoundary policies above (in addition to GitHub's production
# Environment approval gate restricted to main).
# -----------------------------------------------------------------------------
data "aws_iam_policy_document" "github_infra_apply_trust" {
  statement {
    sid     = "GitHubActionsProductionEnvOidc"
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:environment:production"]
    }
  }
}

resource "aws_iam_role" "github_infra_apply" {
  name               = "${var.project_name}-github-infra-apply-role"
  assume_role_policy = data.aws_iam_policy_document.github_infra_apply_trust.json
}

data "aws_iam_policy_document" "github_infra_apply" {
  # checkov:skip=CKV_AWS_107:Terraform CI/CD infra-apply role gated by GitHub production environment (main only) with DenyBootstrapIam and no SSM/SecretsManager read actions.
  # checkov:skip=CKV_AWS_109:All delegated IAM role/user mutations are name-scoped and enforced by 3 bootstrap-owned iam:PermissionsBoundary policies plus DenyBoundaryRemoval.
  # checkov:skip=CKV_AWS_111:Workload Terraform provisioning across EC2/ALB/ECS/ECR/CloudFront/CW requires service-level writes; protected by manual production Environment approval on main.
  # checkov:skip=CKV_AWS_356:Workload Terraform provisioning requires wildcard resources for dynamic VPC/ALB/ECS/CloudFront/CW resources; S3 and IAM statements remain strictly ARN-scoped.
  statement {
    sid    = "WorkloadServices"
    effect = "Allow"
    actions = [
      "ec2:*",
      "elasticloadbalancing:*",
      "ecs:*",
      "ecr:*",
      "cloudfront:*",
      "logs:*",
      "cloudwatch:*",
      "sns:*",
      "application-autoscaling:*",
      "kms:ListAliases",
      "kms:DescribeKey",
      "ses:GetIdentityNotificationAttributes",
      "ses:GetIdentityVerificationAttributes",
      "ses:ListIdentities",
    ]
    resources = ["*"]
  }

  statement {
    sid     = "ProjectS3Buckets"
    effect  = "Allow"
    actions = ["s3:*"]
    resources = [
      local.tfstate_bucket_arn_static,
      "${local.tfstate_bucket_arn_static}/*",
      local.spa_bucket_arn,
      "${local.spa_bucket_arn}/*",
      local.media_bucket_arn,
      "${local.media_bucket_arn}/*",
    ]
  }

  statement {
    sid       = "ServiceLinkedRoles"
    effect    = "Allow"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["arn:aws:iam::${local.account_id}:role/aws-service-role/*"]

    condition {
      test     = "StringEquals"
      variable = "iam:AWSServiceName"
      values = [
        "vpcorigin.cloudfront.amazonaws.com",
        "ecs.amazonaws.com",
        "ecs.application-autoscaling.amazonaws.com",
        "elasticloadbalancing.amazonaws.com",
      ]
    }
  }

  statement {
    sid    = "ManageEcsExecutionRoleBounded"
    effect = "Allow"
    actions = [
      "iam:CreateRole",
      "iam:DeleteRole",
      "iam:UpdateRole",
      "iam:UpdateRoleDescription",
      "iam:UpdateAssumeRolePolicy",
      "iam:PutRolePermissionsBoundary",
      "iam:PutRolePolicy",
      "iam:DeleteRolePolicy",
      "iam:AttachRolePolicy",
      "iam:DetachRolePolicy",
    ]
    resources = [local.ecs_execution_role_arn]

    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [aws_iam_policy.ecs_execution_boundary.arn]
    }
  }

  statement {
    sid    = "ManageEcsTaskRoleBounded"
    effect = "Allow"
    actions = [
      "iam:CreateRole",
      "iam:DeleteRole",
      "iam:UpdateRole",
      "iam:UpdateRoleDescription",
      "iam:UpdateAssumeRolePolicy",
      "iam:PutRolePermissionsBoundary",
      "iam:PutRolePolicy",
      "iam:DeleteRolePolicy",
      "iam:AttachRolePolicy",
      "iam:DetachRolePolicy",
    ]
    resources = [local.ecs_task_role_arn]

    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [aws_iam_policy.ecs_task_boundary.arn]
    }
  }

  statement {
    sid    = "ReadAndTagEcsRoles"
    effect = "Allow"
    actions = [
      "iam:GetRole",
      "iam:TagRole",
      "iam:UntagRole",
      "iam:ListRoleTags",
      "iam:GetRolePolicy",
      "iam:ListRolePolicies",
      "iam:ListAttachedRolePolicies",
      "iam:ListInstanceProfilesForRole",
    ]
    resources = [
      local.ecs_execution_role_arn,
      local.ecs_task_role_arn,
    ]
  }

  statement {
    sid     = "PassEcsRoles"
    effect  = "Allow"
    actions = ["iam:PassRole"]
    resources = [
      local.ecs_execution_role_arn,
      local.ecs_task_role_arn,
    ]

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }

  statement {
    sid    = "ManageSesSmtpUserBounded"
    effect = "Allow"
    actions = [
      "iam:CreateUser",
      "iam:PutUserPermissionsBoundary",
      "iam:PutUserPolicy",
      "iam:DeleteUserPolicy",
      "iam:AttachUserPolicy",
      "iam:DetachUserPolicy",
    ]
    resources = [local.ses_smtp_user_arn]

    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [aws_iam_policy.ses_smtp_boundary.arn]
    }
  }

  statement {
    sid    = "ReadTagAndLifecycleSesSmtpUser"
    effect = "Allow"
    actions = [
      "iam:DeleteUser",
      "iam:GetUser",
      "iam:UpdateUser",
      "iam:TagUser",
      "iam:UntagUser",
      "iam:ListUserTags",
      "iam:GetUserPolicy",
      "iam:ListUserPolicies",
      "iam:ListAttachedUserPolicies",
      "iam:ListGroupsForUser",
      "iam:ListAccessKeys",
    ]
    resources = [local.ses_smtp_user_arn]
  }

  statement {
    sid     = "DenyBootstrapIam"
    effect  = "Deny"
    actions = ["iam:*"]
    resources = [
      aws_iam_openid_connect_provider.github.arn,
      local.github_plan_role_arn,
      local.github_infra_apply_arn,
      local.github_app_deploy_arn,
      aws_iam_policy.ecs_execution_boundary.arn,
      aws_iam_policy.ecs_task_boundary.arn,
      aws_iam_policy.ses_smtp_boundary.arn,
    ]
  }

  statement {
    sid    = "DenyBoundaryRemoval"
    effect = "Deny"
    actions = [
      "iam:DeleteRolePermissionsBoundary",
      "iam:DeleteUserPermissionsBoundary",
    ]
    resources = ["*"]
  }

  statement {
    sid       = "DenyBudgets"
    effect    = "Deny"
    actions   = ["budgets:*"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "github_infra_apply" {
  name   = "infra-apply-policy"
  role   = aws_iam_role.github_infra_apply.id
  policy = data.aws_iam_policy_document.github_infra_apply.json
}

# -----------------------------------------------------------------------------
# Role 3: Automated Main-Branch App Deploy Role (deploy.yml)
# -----------------------------------------------------------------------------
data "aws_iam_policy_document" "github_app_deploy_trust" {
  statement {
    sid     = "GitHubActionsMainBranchOidc"
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:ref:refs/heads/main"]
    }
  }
}

resource "aws_iam_role" "github_app_deploy" {
  name               = "${var.project_name}-github-app-deploy-role"
  assume_role_policy = data.aws_iam_policy_document.github_app_deploy_trust.json
}

data "aws_iam_policy_document" "github_app_deploy" {
  statement {
    sid       = "EcrAuthToken"
    effect    = "Allow"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid    = "EcrPushAndDescribe"
    effect = "Allow"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:CompleteLayerUpload",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
      "ecr:BatchGetImage",
      "ecr:GetDownloadUrlForLayer",
      "ecr:DescribeImages",
      "ecr:DescribeRepositories",
    ]
    resources = [local.backend_ecr_repo_arn]
  }

  statement {
    sid       = "SpaBucketList"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [local.spa_bucket_arn]
  }

  statement {
    sid    = "SpaBucketObjects"
    effect = "Allow"
    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
    ]
    resources = ["${local.spa_bucket_arn}/*"]
  }

  statement {
    sid    = "EcsTaskDefinition"
    effect = "Allow"
    actions = [
      "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "EcsServiceDeploy"
    effect = "Allow"
    actions = [
      "ecs:UpdateService",
      "ecs:DescribeServices",
    ]
    resources = [local.backend_ecs_service_arn]
  }

  statement {
    sid     = "PassEcsRoles"
    effect  = "Allow"
    actions = ["iam:PassRole"]
    resources = [
      local.ecs_execution_role_arn,
      local.ecs_task_role_arn,
    ]

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "github_app_deploy" {
  name   = "app-deploy-policy"
  role   = aws_iam_role.github_app_deploy.id
  policy = data.aws_iam_policy_document.github_app_deploy.json
}
