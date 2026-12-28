output "smtp_user_name" {
  description = "Name of the bounded IAM user for SES SMTP credentials."
  value       = aws_iam_user.ses_smtp.name
}

output "smtp_user_arn" {
  description = "ARN of the bounded IAM user for SES SMTP credentials."
  value       = aws_iam_user.ses_smtp.arn
}

output "sender_identity_arn" {
  description = "ARN of the verified Amazon SES sender email identity."
  value       = data.aws_ses_email_identity.sender.arn
}
