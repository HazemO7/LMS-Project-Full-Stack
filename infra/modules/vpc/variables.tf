variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "aws_region" {
  description = "AWS region for VPC subnets and S3 Gateway Endpoint."
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "Ordered list of two Availability Zones in the target region."
  type        = list(string)
  default     = ["eu-central-1a", "eu-central-1b"]

  validation {
    condition     = length(var.availability_zones) == 2
    error_message = "availability_zones must contain exactly 2 Availability Zones."
  }
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public-a (NAT GW) and public-b (reserved)."
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]

  validation {
    condition     = length(var.public_subnet_cidrs) == 2
    error_message = "public_subnet_cidrs must contain exactly 2 CIDRs."
  }
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private-a and private-b (Internal ALB + ECS Fargate)."
  type        = list(string)
  default     = ["10.0.11.0/24", "10.0.12.0/24"]

  validation {
    condition     = length(var.private_subnet_cidrs) == 2
    error_message = "private_subnet_cidrs must contain exactly 2 CIDRs."
  }
}

variable "backend_port" {
  description = "Container port exposed by the Express backend."
  type        = number
  default     = 8000
}
