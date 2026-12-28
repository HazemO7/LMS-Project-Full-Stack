terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.88, < 6.0"
    }
  }
}

# -----------------------------------------------------------------------------
# SNS Alert Topic & Email Subscription
# Note: Intentionally unencrypted (AWS-managed alias/aws/sns denies CloudWatch
# Alarms kms:GenerateDataKey, and customer-managed KMS keys are out of scope).
# -----------------------------------------------------------------------------
resource "aws_sns_topic" "alerts" {
  # checkov:skip=CKV_AWS_26:AWS-managed alias/aws/sns denies CloudWatch Alarms kms:GenerateDataKey, and customer-managed KMS keys are an explicit non-goal (ADR-11).
  name = "${var.project_name}-alerts"
}

resource "aws_sns_topic_subscription" "alert_email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# -----------------------------------------------------------------------------
# CloudWatch Logs Metric Filter (1/10 Free Custom Metrics)
# -----------------------------------------------------------------------------
resource "aws_cloudwatch_log_metric_filter" "media_deletion_failures" {
  name           = "${var.project_name}-media-deletion-failures"
  log_group_name = var.ecs_log_group_name
  pattern        = "{ ($.message = \"Failed to unlink staged media file\") || ($.message = \"Media reaper item failed\") || ($.message = \"Media reaper cycle failed\") }"

  metric_transformation {
    name      = "MediaDeletionFailures"
    namespace = "FoundryLMS/Media"
    value     = "1"
  }
}

# -----------------------------------------------------------------------------
# 7 CloudWatch Metric Alarms (9 alarm metrics + 4 from ECS TT = 13 total:
# 10 Always Free + 3 paid = $0.30/mo)
# -----------------------------------------------------------------------------
resource "aws_cloudwatch_metric_alarm" "alb_5xx" {
  alarm_name          = "${var.project_name}-alb-5xx"
  alarm_description   = "ALB or backend target 5xx errors >= 5 in 2 out of 3 one-minute periods (M-of-N mitigates FILL delay)."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = 5
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  metric_query {
    id          = "e1"
    expression  = "FILL(m1,0) + FILL(m2,0)"
    label       = "Total ALB and Target 5xx Errors"
    return_data = true
  }

  metric_query {
    id          = "m1"
    return_data = false

    metric {
      metric_name = "HTTPCode_Target_5XX_Count"
      namespace   = "AWS/ApplicationELB"
      period      = 60
      stat        = "Sum"
      dimensions = {
        LoadBalancer = var.alb_arn_suffix
      }
    }
  }

  metric_query {
    id          = "m2"
    return_data = false

    metric {
      metric_name = "HTTPCode_ELB_5XX_Count"
      namespace   = "AWS/ApplicationELB"
      period      = 60
      stat        = "Sum"
      dimensions = {
        LoadBalancer = var.alb_arn_suffix
      }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "healthy_targets" {
  alarm_name          = "${var.project_name}-healthy-targets"
  alarm_description   = "Zero healthy backend targets behind the Internal ALB for 2 minutes (non-breaching at ecs_min_capacity = 0)."
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HealthyHostCount"
  statistic           = "Minimum"
  period              = 60
  evaluation_periods  = 2
  comparison_operator = "LessThanThreshold"
  threshold           = var.ecs_min_capacity > 0 ? 1 : 0
  treat_missing_data  = var.ecs_min_capacity > 0 ? "breaching" : "notBreaching"
  actions_enabled     = var.ecs_min_capacity > 0
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  dimensions = {
    TargetGroup  = var.target_group_arn_suffix
    LoadBalancer = var.alb_arn_suffix
  }
}

resource "aws_cloudwatch_metric_alarm" "ecs_memory_high" {
  alarm_name          = "${var.project_name}-ecs-memory-high"
  alarm_description   = "ECS backend memory utilization > 85% for 5 minutes (guard against 512 MB OOM kills)."
  namespace           = "AWS/ECS"
  metric_name         = "MemoryUtilization"
  statistic           = "Average"
  period              = 60
  evaluation_periods  = 5
  comparison_operator = "GreaterThanThreshold"
  threshold           = 85
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.ecs_service_name
  }
}

resource "aws_cloudwatch_metric_alarm" "ecs_cpu_high" {
  alarm_name          = "${var.project_name}-ecs-cpu-high"
  alarm_description   = "ECS backend CPU utilization > 80% for 5 minutes."
  namespace           = "AWS/ECS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 60
  evaluation_periods  = 5
  comparison_operator = "GreaterThanThreshold"
  threshold           = 80
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.ecs_service_name
  }
}

resource "aws_cloudwatch_metric_alarm" "nat_errors" {
  alarm_name          = "${var.project_name}-nat-errors"
  alarm_description   = "Single-AZ NAT Gateway reported port allocation errors or dropped packets (>= 1 in 1 out of 2 five-minute periods; M-of-N mitigates FILL delay)."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 2
  datapoints_to_alarm = 1
  threshold           = 1
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  metric_query {
    id          = "e1"
    expression  = "FILL(m1,0) + FILL(m2,0)"
    label       = "NAT Port Allocation and Packet Drop Errors"
    return_data = true
  }

  metric_query {
    id          = "m1"
    return_data = false

    metric {
      metric_name = "ErrorPortAllocation"
      namespace   = "AWS/NATGateway"
      period      = 300
      stat        = "Sum"
      dimensions = {
        NatGatewayId = var.nat_gateway_id
      }
    }
  }

  metric_query {
    id          = "m2"
    return_data = false

    metric {
      metric_name = "PacketsDropCount"
      namespace   = "AWS/NATGateway"
      period      = 300
      stat        = "Sum"
      dimensions = {
        NatGatewayId = var.nat_gateway_id
      }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "alb_latency_p95" {
  alarm_name          = "${var.project_name}-alb-latency-p95"
  alarm_description   = "Internal ALB target response time p95 > 2.0 s for 5 minutes."
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  extended_statistic  = "p95"
  period              = 60
  evaluation_periods  = 5
  comparison_operator = "GreaterThanThreshold"
  threshold           = 2.0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  dimensions = {
    TargetGroup  = var.target_group_arn_suffix
    LoadBalancer = var.alb_arn_suffix
  }
}

resource "aws_cloudwatch_metric_alarm" "media_deletion_failed" {
  alarm_name          = "${var.project_name}-media-deletion-failed"
  alarm_description   = "One or more media staging unlink or reaper failures detected in 15 minutes."
  namespace           = "FoundryLMS/Media"
  metric_name         = "MediaDeletionFailures"
  statistic           = "Sum"
  period              = 900
  evaluation_periods  = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = 1
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  depends_on = [aws_cloudwatch_log_metric_filter.media_deletion_failures]
}

# -----------------------------------------------------------------------------
# 3 Saved CloudWatch Logs Insights Query Definitions
# -----------------------------------------------------------------------------
resource "aws_cloudwatch_query_definition" "request_trace" {
  name            = "${var.project_name}/request-trace-by-id"
  log_group_names = [var.ecs_log_group_name]

  query_string = <<-EOT
    fields @timestamp, level, message, error, stack
    | filter @message like /<request-id>/
    | sort @timestamp asc
  EOT
}

resource "aws_cloudwatch_query_definition" "api_5xx_rate" {
  name            = "${var.project_name}/api-5xx-error-rate"
  log_group_names = [var.ecs_log_group_name]

  query_string = <<-EOT
    fields @timestamp, message
    | filter type = "http_request" and message like /" 5[0-9]{2} /
    | stats count() by bin(5m)
  EOT
}

resource "aws_cloudwatch_query_definition" "media_reaper_and_errors" {
  name            = "${var.project_name}/media-reaper-and-errors"
  log_group_names = [var.ecs_log_group_name]

  query_string = <<-EOT
    fields @timestamp, level, message, phase, item, error
    | filter message like /Media reaper/ or message like /Failed to unlink staged media file/ or level = "error" or @message like /Error seeding|Error during seeding/
    | sort @timestamp desc
    | limit 50
  EOT
}

# -----------------------------------------------------------------------------
# CloudWatch Dashboard (1/3 Free Dashboards, 7 Panels)
# -----------------------------------------------------------------------------
resource "aws_cloudwatch_dashboard" "prod" {
  dashboard_name = "${var.project_name}-prod"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "ALB Requests, 4xx & 5xx Counts"
          region = var.aws_region
          stat   = "Sum"
          period = 60
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix],
            [".", "HTTPCode_Target_4XX_Count", ".", "."],
            [".", "HTTPCode_Target_5XX_Count", ".", "."],
            [".", "HTTPCode_ELB_5XX_Count", ".", "."],
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "ALB Target Response Time (p50 & p95)"
          region = var.aws_region
          period = 60
          metrics = [
            ["AWS/ApplicationELB", "TargetResponseTime", "TargetGroup", var.target_group_arn_suffix, "LoadBalancer", var.alb_arn_suffix, { stat = "p50", label = "p50" }],
            ["AWS/ApplicationELB", "TargetResponseTime", "TargetGroup", var.target_group_arn_suffix, "LoadBalancer", var.alb_arn_suffix, { stat = "p95", label = "p95" }],
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 8
        height = 6
        properties = {
          title  = "ALB Target Health"
          region = var.aws_region
          stat   = "Minimum"
          period = 60
          metrics = [
            ["AWS/ApplicationELB", "HealthyHostCount", "TargetGroup", var.target_group_arn_suffix, "LoadBalancer", var.alb_arn_suffix],
            [".", "UnHealthyHostCount", ".", ".", ".", ".", { stat = "Maximum" }],
          ]
        }
      },
      {
        type   = "metric"
        x      = 8
        y      = 6
        width  = 8
        height = 6
        properties = {
          title  = "ECS Backend CPU & Memory Utilization"
          region = var.aws_region
          stat   = "Average"
          period = 60
          yAxis  = { left = { min = 0, max = 100 } }
          metrics = [
            ["AWS/ECS", "CPUUtilization", "ClusterName", var.ecs_cluster_name, "ServiceName", var.ecs_service_name],
            [".", "MemoryUtilization", ".", ".", ".", "."],
          ]
        }
      },
      {
        type   = "metric"
        x      = 16
        y      = 6
        width  = 8
        height = 6
        properties = {
          title  = "Single-AZ NAT Gateway Errors & Drops"
          region = var.aws_region
          stat   = "Sum"
          period = 300
          metrics = [
            ["AWS/NATGateway", "ErrorPortAllocation", "NatGatewayId", var.nat_gateway_id],
            [".", "PacketsDropCount", ".", "."],
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 12
        width  = 8
        height = 6
        properties = {
          title  = "Media Deletion & Reaper Failures"
          region = var.aws_region
          stat   = "Sum"
          period = 900
          metrics = [
            ["FoundryLMS/Media", "MediaDeletionFailures"],
          ]
        }
      },
      {
        type   = "log"
        x      = 8
        y      = 12
        width  = 16
        height = 6
        properties = {
          title  = "Recent Backend Error Logs"
          region = var.aws_region
          view   = "table"
          query  = "SOURCE '${var.ecs_log_group_name}' | fields @timestamp, level, message, error | filter level = \"error\" | sort @timestamp desc | limit 25"
        }
      },
    ]
  })
}
