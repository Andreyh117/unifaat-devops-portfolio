# Padrões de Arquitetura — TechNova

## Microserviços
- Comunicação HTTP síncrona entre serviços (technova-api → technova-notifications)
- Timeout: 2 s para chamadas inter-serviço (medido no Game Day: o timeout vira a latência do pedido quando a dependência cai)
- Resiliência: try/catch com fallback — nunca falhar o pedido por causa de uma dependência secundária (`notificationSent: false`)
- Health check em `/health` obrigatório, devolvendo versão e commit
- Próximo passo: circuit breaker com estado (abrir após N falhas) e outbox para reenviar notificações

## Docker
- Multi-stage build obrigatório (o stage de teste roda lint + testes no build)
- Imagem base: `node:20-alpine` com versão fixa (nunca `latest`) e `apk upgrade` no build
- Usuário non-root obrigatório
- HEALTHCHECK instruction obrigatório
- `init: true` (docker-init como PID 1) para repassar sinais e permitir graceful shutdown
- .dockerignore: excluir node_modules, coverage, .git, .env

## Terraform
- Tags obrigatórias: Name, Project, Environment, ManagedBy (via `default_tags`)
- Variáveis tipadas com validation blocks (ex.: proibir `0.0.0.0/0` em SSH e `:latest` em imagens)
- Outputs para IP, URL e health check URL
- Security Groups: nunca 0.0.0.0/0 em portas administrativas; SSH fechado por padrão
- State remoto no S3 com lock (`use_lockfile`) e um workspace por ambiente
- Learner Lab: usar LabRole/LabInstanceProfile (não é possível criar IAM)
