variable "project_name" {
  description = "Resource naming prefix."
  type        = string
}

variable "image_retention_count" {
  description = "Maximum number of images to retain in the backend ECR repository."
  type        = number
  default     = 15
}
