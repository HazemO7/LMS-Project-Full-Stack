terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.88, < 6.0"
    }
  }
}

data "aws_ses_email_identity" "sender" {
  email = var.ses_sender_identity
}

# Out-of-band CLI IAM access key only (no aws_iam_access_key resource so zero
# SMTP credentials ever enter Terraform state). Bounded by bootstrap policy.
resource "aws_iam_user" "ses_smtp" {
  # checkov:skip=CKV_AWS_273:Dedicated SES SMTP machine identity bounded by bootstrap foundry-lms-ses-smtp-boundary; SESv2 task-role transport deferred to Future Work (ADR-09).
  name                 = "${var.project_name}-ses-smtp-user"
  permissions_boundary = var.ses_smtp_boundary_arn
  force_destroy        = false
}

data "aws_iam_policy_document" "ses_smtp" {
  statement {
    sid       = "SesSendRawEmail"
    effect    = "Allow"
    actions   = ["ses:SendRawEmail"]
    resources = [data.aws_ses_email_identity.sender.arn]
  }
}

resource "aws_iam_user_policy" "ses_smtp" {
  # checkov:skip=CKV_AWS_40:Inline user policy required by CI infra-apply-role permissions boundary design (no iam:CreatePolicy or IAM group management; ADR-09).
  name   = "ses-smtp-send-raw-email"
  user   = aws_iam_user.ses_smtp.name
  policy = data.aws_iam_policy_document.ses_smtp.json
}
