variable "aws_region" {
  description = "Região do Learner Lab"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Prefixo dos recursos"
  type        = string
  default     = "technova-aula10"
}

variable "environment" {
  description = "Ambiente"
  type        = string
  default     = "prod"
}

variable "vpc_cidr" {
  description = "CIDR da VPC (diferente das VPCs do Moodle e da aula 06)"
  type        = string
  default     = "10.10.0.0/16"
}

variable "instance_type" {
  description = "Tipo da EC2 da API"
  type        = string
  default     = "t3.micro"
}

variable "ssh_public_key" {
  description = "Chave pública usada pelo deploy (a privada fica no secret EC2_SSH_PRIVATE_KEY)"
  type        = string
  default     = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKS7Prw8fTm/U7St46WHtXGBTAtJXbsyXfcQq4YDzLkx deploy-aula10"
}

variable "ssh_allowed_cidrs" {
  description = "Origens liberadas na porta 22. Os runners do GitHub não têm IP fixo, por isso 0.0.0.0/0 (ver gitops-cd-analise.md)."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}
