terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # State remoto (mesmo bucket da aula 10); um workspace por ambiente:
  # env:/staging/aula-13/notifications.tfstate e env:/production/...
  backend "s3" {
    bucket       = "technova-tfstate-6325231-aula10"
    key          = "aula-13/notifications.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = {
      Project     = "technova"
      Service     = "notifications"
      Environment = local.environment
      ManagedBy   = "terraform"
    }
  }
}

locals {
  # Workspace "default" = staging (para quem roda local sem selecionar workspace)
  environment = terraform.workspace == "default" ? "staging" : terraform.workspace
  name        = "technova-notifications-${local.environment}"
}

# AMI mais recente do Amazon Linux 2023 (em vez de um ami_id fixo que envelhece)
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]
  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }
}

data "aws_vpc" "default" {
  default = true
}

# Learner Lab: perfil pré-existente (não podemos criar IAM) — permite o pull do ECR
data "aws_iam_instance_profile" "lab" {
  name = "LabInstanceProfile"
}

resource "aws_security_group" "notifications" {
  name        = "${local.name}-sg"
  description = "technova-notifications (${local.environment}): porta 3001"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "HTTP do servico"
    from_port   = 3001
    to_port     = 3001
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  dynamic "ingress" {
    for_each = var.allowed_ssh_cidr == null ? [] : [var.allowed_ssh_cidr]
    content {
      description = "SSH de administracao (opcional)"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
    }
  }

  egress {
    description = "Saida liberada (dnf, ECR)"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${local.name}-sg" }
}

resource "aws_instance" "notifications" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = var.instance_type
  key_name               = var.key_name
  vpc_security_group_ids = [aws_security_group.notifications.id]
  iam_instance_profile   = data.aws_iam_instance_profile.lab.name

  # IMDSv2 obrigatório
  metadata_options {
    http_tokens = "required"
  }

  user_data = templatefile("${path.module}/userdata.sh", {
    docker_image = var.docker_image
    service_port = 3001
    aws_region   = var.aws_region
    environment  = local.environment
  })
  # Deploy imutável: imagem nova => user_data novo => instância nova
  user_data_replace_on_change = true

  lifecycle {
    ignore_changes        = [ami]
    create_before_destroy = true
  }

  tags = { Name = local.name }
}
