output "cluster_name" {
  description = "Name of the ECS cluster."
  value       = aws_ecs_cluster.this.name
}

output "cluster_arn" {
  description = "ARN of the ECS cluster."
  value       = aws_ecs_cluster.this.arn
}

output "service_name" {
  description = "Name of the ECS backend service."
  value       = aws_ecs_service.backend.name
}

output "service_arn" {
  description = "ARN of the ECS backend service."
  value       = aws_ecs_service.backend.id
}

output "base_task_definition_family" {
  description = "Terraform-owned base task definition family rendered by deploy.yml."
  value       = aws_ecs_task_definition.backend_base.family
}

output "base_task_definition_arn" {
  description = "ARN of the latest Terraform-owned base task definition revision."
  value       = aws_ecs_task_definition.backend_base.arn
}

output "log_group_name" {
  description = "Name of the backend CloudWatch Logs group."
  value       = aws_cloudwatch_log_group.backend.name
}

output "log_group_arn" {
  description = "ARN of the backend CloudWatch Logs group."
  value       = aws_cloudwatch_log_group.backend.arn
}

output "execution_role_arn" {
  description = "ARN of the ECS execution role."
  value       = aws_iam_role.ecs_execution.arn
}

output "task_role_arn" {
  description = "ARN of the ECS task role."
  value       = aws_iam_role.ecs_task.arn
}
