# Políticas de Deploy — TechNova

## Pipeline Obrigatória
1. Lint → Test → E2E → Build → Push (ECR, tag `sha-*`) → Deploy Staging → Health Check → Deploy Prod → Health Check

Implementação de referência: `.github/workflows/notifications-ci.yml` e `notifications-cd.yml` (aula 13).

## Regras
- Nunca deploy direto para produção (staging primeiro; a matriz do CD roda com `max-parallel: 1` e `fail-fast`)
- Health check obrigatório pós-deploy (máx. 30 tentativas a cada 10 s)
- Rollback: redeploy de uma tag `sha-*` anterior (`workflow_dispatch` com `image_tag`); nunca para `latest`
- Conventional commits obrigatórios (título do PR e commits, validados pelo `commitlint.yml`)
- PR com review obrigatório para main (1 aprovação, CODEOWNERS, conversas resolvidas, checks verdes)
- Infra temporária do Learner Lab: destruir ao final (`action=destroy`)
