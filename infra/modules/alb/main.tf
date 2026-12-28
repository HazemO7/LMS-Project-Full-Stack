terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.88, < 6.0"
    }
  }
}

resource "aws_lb" "this" {
  # checkov:skip=CKV_AWS_91:ALB access logging omitted to avoid extra S3 log bucket and CloudWatch billing (Section 6.5).
  # checkov:skip=CKV_AWS_150:Deletion protection disabled intentionally to support automated Drill 0 and Day 40-41 teardown (Section 6.5).
  # checkov:skip=CKV2_AWS_20:Internal ALB receives HTTP 80 solely over private CloudFront VPC Origin without a custom paid domain/ACM cert (ADR-02).
  name                       = "${var.project_name}-alb"
  internal                   = true
  load_balancer_type         = "application"
  subnets                    = var.private_subnet_ids
  security_groups            = [var.alb_security_group_id]
  drop_invalid_header_fields = true
  idle_timeout               = var.idle_timeout_seconds
  enable_deletion_protection = false

  tags = {
    Name = "${var.project_name}-alb"
  }
}

resource "aws_lb_target_group" "backend" {
  # checkov:skip=CKV_AWS_378:Private VPC hop from Internal ALB to private-subnet ECS Fargate tasks on port 8000 (ADR-02).
  name                 = "${var.project_name}-backend-tg"
  port                 = var.backend_port
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = var.vpc_id
  deregistration_delay = 30

  health_check {
    enabled             = true
    path                = "/api/health"
    protocol            = "HTTP"
    port                = "traffic-port"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = {
    Name = "${var.project_name}-backend-tg"
  }
}

resource "aws_lb_listener" "http" {
  # checkov:skip=CKV_AWS_2:Internal ALB behind CloudFront VPC Origin uses private HTTP 80 hop without a custom domain/ACM cert (ADR-02).
  # checkov:skip=CKV_AWS_103:TLS 1.2+ is terminated at CloudFront viewer leg; internal VPC Origin hop is private HTTP 80 (ADR-02).
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }
}
