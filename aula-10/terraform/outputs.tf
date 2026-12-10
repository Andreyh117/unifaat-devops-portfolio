output "instance_id" {
  description = "ID da EC2 da API"
  value       = module.api_server.instance_id
}

output "public_ip" {
  description = "IP público da EC2 (o cd.yml localiza a instância pela tag Name)"
  value       = module.api_server.public_ip
}

output "api_url" {
  description = "URL da API"
  value       = "http://${module.api_server.public_ip}:3000"
}
