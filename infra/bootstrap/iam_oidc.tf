locals {
  ecs_execution_role_arn    = "arn:aws:iam::${local.account_id}:role/${var.project_name}-ecs-execution-role"
  ecs_task_role_arn         = "arn:aws:iam::${local.account_id}:role/${var.project_name}-ecs-task-role"
  ses_smtp_user_arn         = "arn:aws:iam::${local.account_id}:user/${var.project_name}-ses-smtp-user"
  github_plan_role_arn      = "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-plan-role"
  github_infra_apply_arn    = "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-infra-apply-role"
  github_app_deploy_arn     = "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-app-deploy-role"
  backend_ecr_repo_arn      = "arn:aws:ecr:${var.aws_region}:${local.account_id}:repository/${var.project_name}-backend"
  backend_ecs_service_arn   = "arn:aws:ecs:${var.aws_region}:${local.account_id}:service/${var.project_name}/backend"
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
# Role 2: Manual Production Environment Infra Apply Role (infra-apply.yml)
# NOTE: iam:PutRolePolicy on foundry-lms-ecs-task-role allows effective
# privilege escalation unless constrained by an iam:PermissionsBoundary;
# GitHub's production Environment approval gate on main is the primary control.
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
    sid    = "ManageEcsRoles"
    effect = "Allow"
    actions = [
      "iam:CreateRole",
      "iam:DeleteRole",
      "iam:GetRole",
      "iam:UpdateRole",
      "iam:UpdateAssumeRolePolicy",
      "iam:TagRole",
      "iam:UntagRole",
      "iam:ListRoleTags",
      "iam:PutRolePolicy",
      "iam:GetRolePolicy",
      "iam:DeleteRolePolicy",
      "iam:ListRolePolicies",
      "iam:AttachRolePolicy",
      "iam:DetachRolePolicy",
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
    sid    = "ManageSesSmtpUser"
    effect = "Allow"
    actions = [
      "iam:CreateUser",
      "iam:DeleteUser",
      "iam:GetUser",
      "iam:UpdateUser",
      "iam:TagUser",
      "iam:UntagUser",
      "iam:ListUserTags",
      "iam:PutUserPolicy",
      "iam:GetUserPolicy",
      "iam:DeleteUserPolicy",
      "iam:ListUserPolicies",
      "iam:AttachUserPolicy",
      "iam:DetachUserPolicy",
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
    ]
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
