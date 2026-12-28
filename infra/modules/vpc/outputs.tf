output "vpc_id" {
  description = "ID of the Foundry LMS VPC."
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "IDs of the two public subnets (public-a hosts NAT Gateway; public-b reserved)."
  value       = [aws_subnet.public_a.id, aws_subnet.public_b.id]
}

output "private_subnet_ids" {
  description = "IDs of the two private subnets hosting the Internal ALB and ECS Fargate tasks."
  value       = [aws_subnet.private_a.id, aws_subnet.private_b.id]
}

output "nat_eip_public_ip" {
  description = "Static public IPv4 address of the Single-AZ NAT Gateway (register <ip>/32 in MongoDB Atlas)."
  value       = aws_eip.nat.public_ip
}

output "nat_eip_allocation_id" {
  description = "Allocation ID of the NAT Gateway Elastic IP."
  value       = aws_eip.nat.id
}

output "nat_gateway_id" {
  description = "ID of the Single-AZ Managed NAT Gateway."
  value       = aws_nat_gateway.this.id
}

output "s3_vpc_endpoint_id" {
  description = "ID of the S3 VPC Gateway Endpoint attached to the shared private route table."
  value       = aws_vpc_endpoint.s3.id
}

output "alb_security_group_id" {
  description = "ID of the Internal ALB security group."
  value       = aws_security_group.alb.id
}

output "ecs_backend_security_group_id" {
  description = "ID of the private ECS Fargate backend security group."
  value       = aws_security_group.ecs_backend.id
}
