# Aula 14 — Chaos Engineering, Governance e DevOps Guardian (Bedrock)

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

## Parte 1 — Chaos + Governance

| Caminho | Papel |
|---|---|
| [`chaos-experiments/docker-compose.chaos.yml`](chaos-experiments/docker-compose.chaos.yml) | technova-api + technova-notifications (aula 13) com `restart: unless-stopped`, `init: true` e health checks de 5 s |
| [`chaos-experiments/run-chaos.sh`](chaos-experiments/run-chaos.sh) | Executa os 3 experimentos e mede o RTO em ms |
| [`chaos-experiments/game-day-report.md`](chaos-experiments/game-day-report.md) | Game Day report com os resultados, as melhorias e as lições aprendidas |
| [`../.github/CODEOWNERS`](../.github/CODEOWNERS) | Donos de infra, pipelines, backend, agente e docs |
| [`../.github/pull_request_template.md`](../.github/pull_request_template.md) | Template de PR com checklist |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Fluxo, regras de proteção da `main` e Conventional Commits |
| [`../commitlint.config.js`](../commitlint.config.js) + [`../.github/workflows/commitlint.yml`](../.github/workflows/commitlint.yml) | Valida o título e os commits de cada PR |

### Resultados (10/12/2026)

| Hipótese | Resultado | RTO | Meta |
|---|---|---|---|
| H1 — crash do processo (`kill -9` no node) | ✅ | **0,88 s** | < 30 s |
| H1 — `docker kill` | ❌ a restart policy não reinicia (parada "manual") | 0,82 s após `docker compose start` | < 30 s |
| H2 — notifications fora do ar | ✅ pedido criado (201, `notificationSent: false`) — resposta em 2,02 s (timeout) | N/A | API não falha |
| H3 — sistema inteiro derrubado | ✅ notifications em 1,12 s, API em 1,36 s | **1,36 s** | < 60 s |

Evidências: [screenshots/01-chaos-experiments.png](screenshots/01-chaos-experiments.png) · [saída bruta](chaos-experiments/evidencias/chaos-run.txt)

### Branch protection da `main`

- 1 aprovação obrigatória e revisão do CODEOWNER.
- Aprovações antigas descartadas a cada push.
- Checks obrigatórios `AI Review (quality gate)` e `Conventional Commits`, com a branch atualizada.
- Conversas resolvidas antes do merge.
- Sem force-push e sem exclusão da branch.

Evidência: [screenshots/03-branch-protection.png](screenshots/03-branch-protection.png). Com os 3 checks verdes, o [PR #12](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/12) ficou `BLOCKED / REVIEW_REQUIRED` até haver uma aprovação.

> Este portfólio tem um único dono, e o GitHub não deixa o autor aprovar o próprio PR. Por isso `enforce_admins` está desligado e o merge foi feito com bypass de administrador, registrado no histórico do PR. Num time, o revisor seria outra pessoa, e o bypass ficaria desligado.

## Parte 2 — DevOps Guardian (Bedrock Agent)

| Caminho | Papel |
|---|---|
| [`bedrock-agent/agent-instruction.md`](bedrock-agent/agent-instruction.md) | Instruction prompt do agente |
| [`bedrock-agent/DESIGN.md`](bedrock-agent/DESIGN.md) | Arquitetura, action groups, KB, modelo, permissões, decisões e estado no Lab |
| [`bedrock-agent/schemas/api-schema.yaml`](bedrock-agent/schemas/api-schema.yaml) | OpenAPI dos 3 action groups |
| [`bedrock-agent/lambdas/`](bedrock-agent/lambdas/) | `analyze_pr` (findings com arquivo:linha), `detect_drift` (lê o plan JSON real), `generate_runbook` |
| [`bedrock-agent/test_local.py`](bedrock-agent/test_local.py) | Testa as 3 Lambdas com eventos do Bedrock, com asserts |
| [`bedrock-agent/terraform/`](bedrock-agent/terraform/) | Lambdas + agente + action groups + alias com `LabRole` (`terraform validate` OK) |
| [`bedrock-agent/knowledge-base/`](bedrock-agent/knowledge-base/) | Padrões, histórico de incidentes (com os achados do Game Day) e políticas de deploy |
| [`../.github/workflows/devops-agent-review.yml`](../.github/workflows/devops-agent-review.yml) | Review em cada PR: Bedrock Agent ou fallback local com a mesma Lambda |

Evidências: [screenshots/02-test-local.png](screenshots/02-test-local.png) · [saída do test_local](bedrock-agent/evidencias/test_local-output.txt) · review real no [PR #12](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/12) ([screenshots/04-pr-devops-guardian.png](screenshots/04-pr-devops-guardian.png))

Na primeira execução real, o agente apontou 10 falsos positivos (`0.0.0.0/0` citado em `.md`/`.txt`). Corrigi a regra no próprio PR: na rodada seguinte, sobraram só 3 avisos no código do agente, que menciona o CIDR de propósito. Detalhes no [DESIGN.md](bedrock-agent/DESIGN.md#estado-no-learner-lab-10122026).

> **Bedrock no Learner Lab:** a role `voclabs` desta conta recebe `AccessDeniedException` em `bedrock:ListFoundationModels`. Por isso o agente **não foi implantado** (só `terraform validate`), e o workflow de review roda no **fallback local**, comentando no PR com a mesma Lambda `analyze_pr`.
