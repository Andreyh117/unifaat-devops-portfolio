terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.100"
    }
  }

  # State remoto: o apply roda no GitHub Actions, então o state não pode ficar no runner.
  # O bucket é criado uma vez por ../bootstrap-backend.sh (o Learner Lab nega
  # s3:GetBucketObjectLockConfiguration, que o recurso aws_s3_bucket consulta).
  # use_lockfile = lock nativo do S3 (Terraform >= 1.10), sem tabela DynamoDB.
  backend "s3" {
    bucket       = "technova-tfstate-6325231-aula10"
    key          = "aula-10/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = var.project_name
      ManagedBy = "Terraform"
      Aula      = "10"
      RA        = "6325231"
    }
  }
}
