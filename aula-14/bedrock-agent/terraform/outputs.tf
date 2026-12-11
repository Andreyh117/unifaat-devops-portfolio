output "agent_id" {
  description = "Gravar como secret BEDROCK_AGENT_ID"
  value       = aws_bedrockagent_agent.guardian.agent_id
}

output "agent_alias_id" {
  description = "Gravar como secret BEDROCK_AGENT_ALIAS_ID"
  value       = aws_bedrockagent_agent_alias.live.agent_alias_id
}

output "lambda_arns" {
  description = "ARNs das Lambdas dos action groups"
  value       = { for k, f in aws_lambda_function.action : k => f.arn }
}
