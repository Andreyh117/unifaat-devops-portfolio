# Histórico de Incidentes — TechNova

> INC-001 e INC-002 são os cenários de referência da aula 14. GD-001 a GD-003 são achados reais do Game Day de 10/12/2026 (`aula-14/chaos-experiments/game-day-report.md`).

## INC-001: OOM Kill no technova-notifications
- **Data:** 2025-01-15
- **Causa:** Memory leak no serviço de notificações
- **Impacto:** Serviço indisponível por 45 segundos
- **Resolução:** Restart automático via Docker restart policy
- **Prevenção:** Adicionar limite de memória (256MB) e alertas

## INC-002: Drift no Security Group
- **Data:** 2025-02-03
- **Causa:** Desenvolvedor alterou SG manualmente via console
- **Impacto:** Porta exposta para 0.0.0.0/0 por 2 horas
- **Resolução:** terraform apply para restaurar
- **Prevenção:** Deny policy no AWS Organizations + drift check diário

## GD-001: `docker kill` não é recuperado pela restart policy
- **Data:** 2026-12-10 (Game Day)
- **Causa:** `restart: unless-stopped` trata `docker kill`/`docker stop` como parada manual
- **Impacto:** Serviço ficaria fora até ação humana (no teste, voltou em 0,8 s após `docker compose start`)
- **Prevenção:** Orquestrador com estado desejado (ECS/K8s) e alarme de health check que avise o on-call

## GD-002: Latência de 2 s por pedido com o notifications fora
- **Data:** 2026-12-10 (Game Day)
- **Causa:** Sem circuit breaker com estado, cada pedido espera o timeout inteiro da chamada
- **Impacto:** Pedidos criados (HTTP 201), mas com resposta 10× mais lenta
- **Prevenção:** Circuit breaker (abrir após N falhas) + fila para reenvio das notificações

## GD-003: RTO de 1,4 s, mas RPO total
- **Data:** 2026-12-10 (Game Day)
- **Causa:** Pedidos e notificações guardados em memória
- **Impacto:** Recuperação rápida do serviço com perda de todos os dados
- **Prevenção:** Persistência em PostgreSQL (RDS) com backup
