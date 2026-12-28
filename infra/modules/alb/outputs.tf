output "alb_arn" {
  description = "ARN of the Internal Application Load Balancer."
  value       = aws_lb.this.arn
}

output "alb_arn_suffix" {
  description = "ARN suffix of the Internal ALB for CloudWatch LoadBalancer dimensions."
  value       = aws_lb.this.arn_suffix
}

output "alb_dns_name" {
  description = "Internal DNS name of the Application Load Balancer."
  value       = aws_lb.this.dns_name
}

output "target_group_arn" {
  description = "ARN of the backend ECS IP target group."
  value       = aws_lb_target_group.backend.arn
}

output "target_group_arn_suffix" {
  description = "ARN suffix of the backend target group for CloudWatch TargetGroup dimensions."
  value       = aws_lb_target_group.backend.arn_suffix
}

output "http_listener_arn" {
  description = "ARN of the internal HTTP :80 listener."
  value       = aws_lb_listener.http.arn
}
