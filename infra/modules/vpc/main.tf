terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.88, < 6.0"
    }
  }
}

resource "aws_vpc" "this" {
  # checkov:skip=CKV2_AWS_11:VPC Flow Logs omitted to avoid unbudgeted CloudWatch Logs ingestion charges (Section 6.5).
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = "${var.project_name}-vpc"
  }
}

resource "aws_default_security_group" "default" {
  vpc_id = aws_vpc.this.id

  tags = {
    Name = "${var.project_name}-default-sg-restricted"
  }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id

  tags = {
    Name = "${var.project_name}-igw"
  }
}

# -----------------------------------------------------------------------------
# Subnets (2 AZs: public-a hosts Single-AZ NAT GW; public-b reserved;
# private-a & private-b host Internal ALB + Private ECS Fargate tasks)
# -----------------------------------------------------------------------------
resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.this.id
  cidr_block              = var.public_subnet_cidrs[0]
  availability_zone       = var.availability_zones[0]
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_name}-public-a"
    Tier = "public"
  }
}

resource "aws_subnet" "public_b" {
  vpc_id                  = aws_vpc.this.id
  cidr_block              = var.public_subnet_cidrs[1]
  availability_zone       = var.availability_zones[1]
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_name}-public-b"
    Tier = "public"
  }
}

resource "aws_subnet" "private_a" {
  vpc_id                  = aws_vpc.this.id
  cidr_block              = var.private_subnet_cidrs[0]
  availability_zone       = var.availability_zones[0]
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_name}-private-a"
    Tier = "private"
  }
}

resource "aws_subnet" "private_b" {
  vpc_id                  = aws_vpc.this.id
  cidr_block              = var.private_subnet_cidrs[1]
  availability_zone       = var.availability_zones[1]
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_name}-private-b"
    Tier = "private"
  }
}

# -----------------------------------------------------------------------------
# Single-AZ Managed NAT Gateway + Static Elastic IP (in public-a)
# Shared across both private subnets so all ECS tasks share one <NAT-EIP>/32
# allowlisted in MongoDB Atlas Network Access.
# -----------------------------------------------------------------------------
resource "aws_eip" "nat" {
  domain     = "vpc"
  depends_on = [aws_internet_gateway.this]

  tags = {
    Name = "${var.project_name}-nat-eip"
  }
}

resource "aws_nat_gateway" "this" {
  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.public_a.id
  depends_on    = [aws_internet_gateway.this]

  tags = {
    Name = "${var.project_name}-nat-gw"
  }
}

# -----------------------------------------------------------------------------
# Route Tables & Associations
# -----------------------------------------------------------------------------
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id

  tags = {
    Name = "${var.project_name}-public-rt"
  }
}

resource "aws_route" "public_internet" {
  route_table_id         = aws_route_table.public.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.this.id
}

resource "aws_route_table_association" "public_a" {
  subnet_id      = aws_subnet.public_a.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "public_b" {
  subnet_id      = aws_subnet.public_b.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table" "private" {
  vpc_id = aws_vpc.this.id

  tags = {
    Name = "${var.project_name}-private-rt"
  }
}

resource "aws_route" "private_nat_egress" {
  route_table_id         = aws_route_table.private.id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.this.id
}

resource "aws_route_table_association" "private_a" {
  subnet_id      = aws_subnet.private_a.id
  route_table_id = aws_route_table.private.id
}

resource "aws_route_table_association" "private_b" {
  subnet_id      = aws_subnet.private_b.id
  route_table_id = aws_route_table.private.id
}

# -----------------------------------------------------------------------------
# S3 VPC Gateway Endpoint ($0.00) on Shared Private Route Table
# Default full-access policy keeps both S3 media calls/streams AND ECR image
# layer S3 downloads off the NAT Gateway.
# -----------------------------------------------------------------------------
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.this.id
  service_name      = "com.amazonaws.${var.aws_region}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [aws_route_table.private.id]

  tags = {
    Name = "${var.project_name}-s3-gateway-endpoint"
  }
}

# -----------------------------------------------------------------------------
# Security Groups
# Note: alb-sg TCP 80 ingress from CloudFront-VPCOrigins-Service-SG is attached
# in infra/environments/prod/main.tf after aws_cloudfront_vpc_origin exists.
# -----------------------------------------------------------------------------
resource "aws_security_group" "alb" {
  # checkov:skip=CKV2_AWS_5:Attached across module boundary to the Internal ALB in module.alb.
  name                   = "${var.project_name}-alb-sg"
  description            = "Internal ALB security group (inbound from CloudFront VPC Origin attached in root module)."
  vpc_id                 = aws_vpc.this.id
  revoke_rules_on_delete = true

  tags = {
    Name = "${var.project_name}-alb-sg"
  }
}

resource "aws_security_group" "ecs_backend" {
  # checkov:skip=CKV2_AWS_5:Attached across module boundary to the private ECS Fargate service in module.ecs.
  name                   = "${var.project_name}-ecs-backend-sg"
  description            = "Private ECS Fargate backend tasks security group."
  vpc_id                 = aws_vpc.this.id
  revoke_rules_on_delete = true

  tags = {
    Name = "${var.project_name}-ecs-backend-sg"
  }
}

resource "aws_vpc_security_group_egress_rule" "alb_to_ecs" {
  security_group_id            = aws_security_group.alb.id
  description                  = "Allow Internal ALB to forward HTTP traffic to private ECS backend tasks."
  ip_protocol                  = "tcp"
  from_port                    = var.backend_port
  to_port                      = var.backend_port
  referenced_security_group_id = aws_security_group.ecs_backend.id
}

resource "aws_vpc_security_group_ingress_rule" "ecs_from_alb" {
  security_group_id            = aws_security_group.ecs_backend.id
  description                  = "Allow HTTP traffic from Internal ALB security group only."
  ip_protocol                  = "tcp"
  from_port                    = var.backend_port
  to_port                      = var.backend_port
  referenced_security_group_id = aws_security_group.alb.id
}

resource "aws_vpc_security_group_egress_rule" "ecs_https" {
  security_group_id = aws_security_group.ecs_backend.id
  description       = "Allow HTTPS egress for S3 (Gateway Endpoint), ECR, SSM, CloudWatch Logs, and Atlas TLS."
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_egress_rule" "ecs_mongodb" {
  security_group_id = aws_security_group.ecs_backend.id
  description       = "Allow MongoDB Atlas TLS wire protocol egress via static NAT EIP."
  ip_protocol       = "tcp"
  from_port         = 27017
  to_port           = 27017
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_egress_rule" "ecs_ses_smtp" {
  security_group_id = aws_security_group.ecs_backend.id
  description       = "Allow Amazon SES SMTP STARTTLS egress via NAT Gateway."
  ip_protocol       = "tcp"
  from_port         = 587
  to_port           = 587
  cidr_ipv4         = "0.0.0.0/0"
}
