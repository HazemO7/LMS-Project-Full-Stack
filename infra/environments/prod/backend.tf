terraform {
  backend "s3" {
    # Bucket name is supplied via -backend-config="bucket=foundry-lms-tfstate-<account-id>"
    key          = "prod/terraform.tfstate"
    region       = "eu-central-1"
    encrypt      = true
    use_lockfile = true
  }
}
