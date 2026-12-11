variable "aws_region" {
  description = "Região AWS (Learner Lab: us-east-1)"
  type        = string
  default     = "us-east-1"
}

variable "docker_image" {
  description = "Imagem completa no ECR (registry/technova-notifications:tag). Use uma tag imutável (sha-*)."
  type        = string

  validation {
    condition     = can(regex("\\.dkr\\.ecr\\..+\\.amazonaws\\.com/.+:.+", var.docker_image)) && !endswith(var.docker_image, ":latest")
    error_message = "Informe uma imagem do ECR com tag imutável (ex.: .../technova-notifications:sha-abc1234); ':latest' não é aceito."
  }
}

variable "instance_type" {
  description = "Tipo da EC2"
  type        = string
  default     = "t3.micro"
}

variable "key_name" {
  description = "Key pair SSH (opcional; o deploy não usa SSH)"
  type        = string
  default     = null
}

variable "allowed_ssh_cidr" {
  description = "CIDR liberado para SSH (/32 do administrador). null = porta 22 fechada"
  type        = string
  default     = null

  validation {
    condition     = var.allowed_ssh_cidr == null || try(var.allowed_ssh_cidr != "0.0.0.0/0", false)
    error_message = "SSH para 0.0.0.0/0 não é permitido."
  }
}
