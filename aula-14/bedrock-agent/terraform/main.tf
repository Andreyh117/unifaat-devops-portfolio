terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
  }
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = {
      Project     = "technova"
      Environment = var.environment
      ManagedBy   = "terraform"
      Service     = "devops-guardian"
    }
  }
}

locals {
  actions = {
    analyze_pr       = { group = "pr-analyzer", description = "Analisa diffs de Pull Requests (segurança, Docker, Terraform, conventional commits)" }
    detect_drift     = { group = "drift-detector", description = "Detecta drift entre a infraestrutura real e o Terraform" }
    generate_runbook = { group = "runbook-generator", description = "Gera runbooks operacionais para incidentes" }
  }
}

data "aws_caller_identity" "current" {}

# Learner Lab: não é possível criar roles — usa a LabRole pré-existente
data "aws_iam_role" "lab" {
  name = "LabRole"
}

# ---------- Lambdas (uma por action group) ----------
data "archive_file" "lambda" {
  for_each    = local.actions
  type        = "zip"
  source_file = "${path.module}/../lambdas/${each.key}/handler.py"
  output_path = "${path.module}/.build/${each.key}.zip"
}

resource "aws_lambda_function" "action" {
  for_each         = local.actions
  function_name    = "technova-guardian-${replace(each.key, "_", "-")}"
  description      = each.value.description
  role             = data.aws_iam_role.lab.arn
  runtime          = "python3.12"
  handler          = "handler.lambda_handler"
  filename         = data.archive_file.lambda[each.key].output_path
  source_code_hash = data.archive_file.lambda[each.key].output_base64sha256
  timeout          = 30
  memory_size      = 256

  tags = { Name = "technova-guardian-${replace(each.key, "_", "-")}" }
}

# Só o agente desta conta pode invocar as Lambdas
resource "aws_lambda_permission" "bedrock" {
  for_each       = local.actions
  statement_id   = "AllowBedrockAgent"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.action[each.key].function_name
  principal      = "bedrock.amazonaws.com"
  source_account = data.aws_caller_identity.current.account_id
  source_arn     = aws_bedrockagent_agent.guardian.agent_arn
}

# ---------- Agente ----------
resource "aws_bedrockagent_agent" "guardian" {
  agent_name                  = "technova-devops-guardian"
  description                 = "Engenheiro DevOps virtual da TechNova: review de PR, drift e runbooks"
  agent_resource_role_arn     = data.aws_iam_role.lab.arn
  foundation_model            = var.foundation_model
  instruction                 = file("${path.module}/../agent-instruction.md")
  idle_session_ttl_in_seconds = 600
  prepare_agent               = true

  tags = { Name = "technova-devops-guardian" }
}

resource "aws_bedrockagent_agent_action_group" "action" {
  for_each                   = local.actions
  action_group_name          = each.value.group
  description                = each.value.description
  agent_id                   = aws_bedrockagent_agent.guardian.agent_id
  agent_version              = "DRAFT"
  skip_resource_in_use_check = true

  action_group_executor {
    lambda = aws_lambda_function.action[each.key].arn
  }

  # Cada action group expõe só a sua operação do schema
  api_schema {
    payload = yamlencode(merge(
      yamldecode(file("${path.module}/../schemas/api-schema.yaml")),
      { paths = { for p, v in yamldecode(file("${path.module}/../schemas/api-schema.yaml")).paths : p => v if p == "/${replace(each.key, "_", "-")}" } }
    ))
  }
}

resource "aws_bedrockagent_agent_alias" "live" {
  agent_alias_name = "live"
  agent_id         = aws_bedrockagent_agent.guardian.agent_id
  description      = "Alias usado pelo workflow devops-agent-review.yml"

  depends_on = [aws_bedrockagent_agent_action_group.action]
}
