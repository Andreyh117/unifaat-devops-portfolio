# Aula 13 — Microserviço technova-notifications com pipeline E2E

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

[![CI](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/notifications-ci.yml/badge.svg)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/notifications-ci.yml)
[![CD](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/notifications-cd.yml/badge.svg)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/notifications-cd.yml)

```
push na main ─► CI: lint ─► test (13 testes, 95%) ─► E2E (compose) ─► build + push ECR (sha-*, latest)
                                                                              │ workflow_run
                                                                              ▼
                          CD: resolver imagem ─► staging (terraform apply + health) ─► production (apply + health)
```

| Caminho | Papel |
|---|---|
| [`technova-notifications/`](technova-notifications/) | Serviço Express (`POST /notifications/send`, `GET /notifications`, `GET /notifications/:orderId`, `/health`), Dockerfile multi-stage (o build roda lint e testes), usuário não-root, `HEALTHCHECK` |
| [`technova-api/`](technova-api/) | API de pedidos 2.0.0: `POST /orders` chama o serviço de notificações (timeout de 2 s); se ele cair, o pedido é criado com `notificationSent: false` (degradação graciosa, testada) |
| [`docker-compose.yml`](docker-compose.yml) | Os dois serviços; a API só sobe com o notifications saudável |
| [`e2e/`](e2e/) + [`scripts/run-e2e.sh`](scripts/run-e2e.sh) | E2E sem mocks: pedido → notificação → consulta; roda também no CI |
| [`terraform/notifications/`](terraform/notifications/) | EC2 AL2023 `t3.micro` + SG (3001; SSH fechado por padrão) + `LabInstanceProfile` (pull do ECR sem chaves) + IMDSv2. Deploy imutável (`user_data_replace_on_change`), state no S3 com um workspace por ambiente; `:latest` é rejeitado por `validation` |
| [`../.github/workflows/notifications-ci.yml`](../.github/workflows/notifications-ci.yml) | lint → test → E2E → build/push no Amazon ECR (só na `main`) |
| [`../.github/workflows/notifications-cd.yml`](../.github/workflows/notifications-cd.yml) | `workflow_run` do CI → staging → production com health check; `workflow_dispatch` para rollback (`image_tag`) ou `destroy` |

## Evidências (10–11/12/2026)

| Evidência | Execução | Screenshot |
|---|---|---|
| CI verde e imagem `sha-55285fe` publicada no ECR | [run 48689579203](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48689579203) | [01-ci-verde-ecr.png](screenshots/01-ci-verde-ecr.png) |
| CD: staging e production com health check OK | [run 48689867554](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48689867554) | [02-cd-staging-production.png](screenshots/02-cd-staging-production.png) |
| `/health` das 2 EC2 na AWS, imagem no ECR, `LabInstanceProfile` | — | [03-aws-health-ecr.png](screenshots/03-aws-health-ecr.png) · [evidencias/aws-deploy.txt](evidencias/aws-deploy.txt) |
| E2E pedido → notificação (3/3) | local e no job E2E do CI | [04-e2e.png](screenshots/04-e2e.png) · [evidencias/e2e.txt](evidencias/e2e.txt) |
| PR com lint, test, E2E e AI review verdes | [PR #11](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/11) | — |
| Destroy dos 2 ambientes (`Destroy complete! Resources: 2 destroyed.` ×2) | [run 48690571616](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48690571616) | — |

## Decisões em relação ao enunciado

- **Node 20** em vez de 18 (o 18 saiu de suporte) e `fetch` nativo em vez de `axios`.
- **Tag imutável no deploy:** o CD implanta `sha-<commit>`, nunca `latest`, para que o rollback seja confiável.
- **Sem `ami_id`/`key_name` em secrets:** a AMI vem de um data source, e o deploy não usa SSH (a instância nova faz o pull no boot).
- **Staging e production por workspace**, no mesmo código, com states separados.
- **O e-mail do cliente não vai para o log** do serviço (dado pessoal).
