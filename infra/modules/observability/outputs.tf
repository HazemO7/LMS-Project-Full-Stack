output "sns_topic_arn" {
  description = "ARN of the CloudWatch operational alerts SNS topic."
  value       = aws_sns_topic.alerts.arn
}

output "dashboard_name" {
  description = "Name of the production CloudWatch Dashboard."
  value       = aws_cloudwatch_dashboard.prod.dashboard_name
}

output "alarm_names" {
  description = "Names of all 7 explicit CloudWatch alarms."
  value = [
    aws_cloudwatch_metric_alarm.alb_5xx.alarm_name,
    aws_cloudwatch_metric_alarm.healthy_targets.alarm_name,
    aws_cloudwatch_metric_alarm.ecs_memory_high.alarm_name,
    aws_cloudwatch_metric_alarm.ecs_cpu_high.alarm_name,
    aws_cloudwatch_metric_alarm.nat_errors.alarm_name,
    aws_cloudwatch_metric_alarm.alb_latency_p95.alarm_name,
    aws_cloudwatch_metric_alarm.media_deletion_failed.alarm_name,
  ]
}
