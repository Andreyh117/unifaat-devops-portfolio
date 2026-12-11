variable "aws_region" {
  description = "Região AWS (Learner Lab: us-east-1)"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Ambiente"
  type        = string
  default     = "staging"
}

variable "foundation_model" {
  description = "Modelo do Bedrock (rápido e barato para code review)"
  type        = string
  default     = "anthropic.claude-3-haiku-20240307-v1:0"
}
