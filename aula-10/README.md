# Aula 10 — Terraform Automatizado (GitOps) e CD Pipelines

[![Terraform Apply](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/terraform-apply.yml/badge.svg)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/terraform-apply.yml)
[![CD](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/cd.yml/badge.svg)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/cd.yml)

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

## Estrutura

| Caminho | Papel |
|---|---|
| [`terraform/`](terraform/) | VPC, subnet pública, SG (22/3000), key pair e EC2 `t3.micro` com `LabInstanceProfile` (módulos da aula 06). Backend S3 com `use_lockfile` |
| [`bootstrap-backend.sh`](bootstrap-backend.sh) | Cria uma vez o bucket do state (versionado, cifrado, privado) |
| [`technova-api/`](technova-api/) | API 1.3.1; `Dockerfile` multi-stage com o commit gravado na imagem |
| [`../.github/workflows/terraform-plan.yml`](../.github/workflows/terraform-plan.yml) | PR: `fmt -check`, `validate`, `plan` comentado no PR (atualizado); destroy exige o label `allow-destroy` |
| [`../.github/workflows/terraform-apply.yml`](../.github/workflows/terraform-apply.yml) | Merge na `main`: `apply -auto-approve` |
| [`../.github/workflows/terraform-destroy.yml`](../.github/workflows/terraform-destroy.yml) | Destroy manual, só com a confirmação `destroy-aula10` |
| [`../.github/workflows/cd.yml`](../.github/workflows/cd.yml) | lint → test → build/push ECR → deploy Recreate via SSH → health check; rollback por `image_tag` |
| [`gitops-cd-analise.md`](gitops-cd-analise.md) | Análise |
| [`docs/runbook-rollback.md`](docs/runbook-rollback.md) | Procedimento de rollback testado |

## Como reproduzir

1. No Learner Lab, carregar as credenciais e rodar `./aula-10/bootstrap-backend.sh`.
2. Gravar os secrets: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` e `AWS_SESSION_TOKEN`
   (regravar a cada sessão do Lab) e `EC2_SSH_PRIVATE_KEY` (par da chave pública em
   `terraform/variables.tf`).
3. Abrir um PR alterando `aula-10/terraform/`: o plan aparece como comentário. O merge executa o apply.
4. Fazer push em `aula-10/technova-api/` na `main`: o CD faz o build, publica no ECR e implanta na EC2.
5. Rollback: `gh workflow run cd.yml -f image_tag=<tag>`.
6. Ao final: `gh workflow run terraform-destroy.yml -f confirmacao=destroy-aula10`.

## Evidências

| Evidência | Execução | Screenshot |
|---|---|---|
| Plan como comentário no PR | [PR #7](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/7) · [run 48634441529](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48634441529) | [plan-pr-comment.png](screenshots/plan-pr-comment.png) |
| Apply após o merge | [run 48634584975](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48634584975) | [apply-success.png](screenshots/apply-success.png) |
| CD completo verde | [run 48635987177](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48635987177) | [cd-pipeline-green.png](screenshots/cd-pipeline-green.png) |
| Health check no log (deploy e rollback) | runs 48635987177 e 48635443396 | [health-check-pass.png](screenshots/health-check-pass.png) |

Os logs textuais estão em [`evidencias/`](evidencias/).

> **Estado atual:** a infraestrutura foi destruída em 10/12/2026 pelo workflow `terraform-destroy.yml` ([run 48636797025](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48636797025), `Destroy complete! Resources: 8 destroyed.`), depois da coleta das evidências. Para recriá-la, basta rodar o Terraform Apply (`workflow_dispatch`) com os secrets da sessão atual do Lab.
