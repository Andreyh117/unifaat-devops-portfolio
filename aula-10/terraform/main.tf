data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-2023*-x86_64"]
  }
}

module "vpc" {
  source       = "./modules/vpc"
  vpc_cidr     = var.vpc_cidr
  project_name = var.project_name
  environment  = var.environment
  subnets = {
    public-1 = { cidr = cidrsubnet(var.vpc_cidr, 8, 1), az = data.aws_availability_zones.available.names[0], type = "public" }
  }
}

module "api_sg" {
  source       = "./modules/security-group"
  name         = "${var.project_name}-api-sg"
  vpc_id       = module.vpc.vpc_id
  project_name = var.project_name
  environment  = var.environment
  ingress_rules = [
    { from_port = 22, to_port = 22, protocol = "tcp", description = "SSH do deploy (GitHub Actions)", cidr_blocks = var.ssh_allowed_cidrs },
    { from_port = 3000, to_port = 3000, protocol = "tcp", description = "TechNova API", cidr_blocks = ["0.0.0.0/0"] },
  ]
}

resource "aws_key_pair" "deploy" {
  key_name   = "${var.project_name}-deploy"
  public_key = var.ssh_public_key
}

module "api_server" {
  source               = "./modules/ec2"
  instance_name        = "${var.project_name}-api"
  instance_type        = var.instance_type
  ami_id               = data.aws_ami.al2023.id
  subnet_id            = module.vpc.public_subnet_ids[0]
  security_group_ids   = [module.api_sg.sg_id]
  key_name             = aws_key_pair.deploy.key_name
  iam_instance_profile = "LabInstanceProfile" # role do Lab: permite o pull do ECR sem chaves na EC2
  user_data            = file("${path.module}/user_data.sh")
  project_name         = var.project_name
  environment          = var.environment
}
