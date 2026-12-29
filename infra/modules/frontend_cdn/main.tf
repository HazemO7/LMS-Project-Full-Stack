terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.88, < 6.0"
    }
  }
}

data "aws_cloudfront_cache_policy" "caching_disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewer"
}

resource "aws_cloudfront_cache_policy" "spa_origin_cache_control" {
  name        = "${var.project_name}-spa-origin-cache-control"
  comment     = "Honor S3 Cache-Control headers (min/default TTL 0) without forwarding viewer Host or cookies to S3 OAC."
  min_ttl     = 0
  default_ttl = 0
  max_ttl     = 31536000

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true

    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

locals {
  media_origin = "https://${var.media_bucket_regional_domain_name}"
  csp_value    = "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: ${local.media_origin}; media-src 'self' blob: ${local.media_origin}; connect-src 'self' ${local.media_origin} https://accounts.google.com/gsi/; frame-src 'self' https://www.youtube.com https://accounts.google.com/gsi/; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
}

# -----------------------------------------------------------------------------
# Private S3 SPA Bucket (OAC, SSE-S3, Versioned, 2-Rule Noncurrent/Marker Cleanup)
# -----------------------------------------------------------------------------
resource "aws_s3_bucket" "spa" {
  bucket        = var.spa_bucket_name
  force_destroy = true

  tags = {
    Name = var.spa_bucket_name
  }
}

resource "aws_s3_bucket_public_access_block" "spa" {
  bucket = aws_s3_bucket.spa.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "spa" {
  bucket = aws_s3_bucket.spa.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "spa" {
  bucket = aws_s3_bucket.spa.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "spa" {
  bucket = aws_s3_bucket.spa.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "spa" {
  bucket = aws_s3_bucket.spa.id

  rule {
    id     = "expire-noncurrent-spa-versions"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 7
    }
  }

  rule {
    id     = "cleanup-expired-delete-markers"
    status = "Enabled"

    filter {}

    expiration {
      expired_object_delete_marker = true
    }
  }

  rule {
    id     = "abort-incomplete-multipart-uploads"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }

  depends_on = [aws_s3_bucket_versioning.spa]
}

# -----------------------------------------------------------------------------
# CloudFront OAC, VPC Origin, Viewer-Request Function & Response Headers Policy
# -----------------------------------------------------------------------------
resource "aws_cloudfront_origin_access_control" "spa" {
  name                              = "${var.project_name}-spa-oac"
  description                       = "Origin Access Control for private Foundry LMS SPA S3 bucket."
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_vpc_origin" "alb" {
  vpc_origin_endpoint_config {
    arn                    = var.alb_arn
    http_port              = 80
    https_port             = 443
    name                   = "${var.project_name}-internal-alb"
    origin_protocol_policy = "http-only"

    origin_ssl_protocols {
      items    = ["TLSv1.2"]
      quantity = 1
    }
  }

  timeouts {
    create = "30m"
    update = "30m"
    delete = "30m"
  }
}

resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "${var.project_name}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite non-asset SPA paths on /* to /index.html without touching /api/*."
  publish = true
  code    = file("${path.module}/spa-rewrite.js")
}

resource "aws_cloudfront_response_headers_policy" "spa_security" {
  # checkov:skip=CKV_AWS_259:HSTS enforces max-age=31536000 and includeSubDomains; preload=false is required on shared *.cloudfront.net domain (Section 6.4).
  name    = "${var.project_name}-spa-security-headers"
  comment = "Security headers and Phase 3 Report-Only CSP attached to /* only."

  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      preload                    = false
      override                   = true
    }

    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "SAMEORIGIN"
      override     = true
    }

    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
  }

  custom_headers_config {
    items {
      header   = "Content-Security-Policy-Report-Only"
      value    = local.csp_value
      override = true
    }
  }
}

# -----------------------------------------------------------------------------
# CloudFront Distribution (/* -> Private S3 SPA; /api/* -> Internal ALB VPC Origin)
# -----------------------------------------------------------------------------
resource "aws_cloudfront_distribution" "this" {
  # checkov:skip=CKV_AWS_68:AWS WAF is an explicit non-goal (~$11/45d; Section 6.5).
  # checkov:skip=CKV2_AWS_47:AWS WAFv2 Log4j AMR is an explicit non-goal (Section 6.5).
  # checkov:skip=CKV_AWS_86:CloudFront access logging omitted to avoid extra S3 log bucket billing (Section 6.5).
  # checkov:skip=CKV_AWS_174:Uses CloudFront default *.cloudfront.net TLS certificate; custom domain/ACM cert is an explicit non-goal (ADR-02).
  # checkov:skip=CKV2_AWS_42:Uses CloudFront default *.cloudfront.net HTTPS certificate; custom paid domain is an explicit non-goal (ADR-02).
  # checkov:skip=CKV_AWS_310:Single-region portfolio distribution; multi-origin failover group is out of scope.
  # checkov:skip=CKV_AWS_374:Public portfolio demo intentionally permits global viewer access without geo-restriction.
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "Foundry LMS SPA and private API VPC Origin distribution."
  default_root_object = "index.html"
  price_class         = "PriceClass_200"
  http_version        = "http2and3"

  origin {
    domain_name              = aws_s3_bucket.spa.bucket_regional_domain_name
    origin_id                = "s3-spa"
    origin_access_control_id = aws_cloudfront_origin_access_control.spa.id
  }

  origin {
    domain_name = var.alb_dns_name
    origin_id   = "alb-api"

    vpc_origin_config {
      vpc_origin_id       = aws_cloudfront_vpc_origin.alb.id
      origin_read_timeout = 60
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = "alb-api"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = false
    cache_policy_id          = data.aws_cloudfront_cache_policy.caching_disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
  }

  default_cache_behavior {
    target_origin_id           = "s3-spa"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = aws_cloudfront_cache_policy.spa_origin_cache_control.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.spa_security.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# -----------------------------------------------------------------------------
# Private SPA Bucket Policy (HTTPS-Only + CloudFront OAC SourceArn)
# -----------------------------------------------------------------------------
data "aws_iam_policy_document" "spa_bucket_policy" {
  statement {
    sid     = "DenyInsecureTransport"
    effect  = "Deny"
    actions = ["s3:*"]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    resources = [
      aws_s3_bucket.spa.arn,
      "${aws_s3_bucket.spa.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  statement {
    sid     = "AllowCloudFrontOacRead"
    effect  = "Allow"
    actions = ["s3:GetObject"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    resources = ["${aws_s3_bucket.spa.arn}/*"]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.this.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "spa" {
  bucket = aws_s3_bucket.spa.id
  policy = data.aws_iam_policy_document.spa_bucket_policy.json
}
