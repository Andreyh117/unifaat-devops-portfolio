# Aula 09 — Docker Registry (Amazon ECR) e IA no CI/CD

[![AI Review](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/ai-review.yml/badge.svg)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/ai-review.yml)
[![Security Scan](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/security-scan.yml/badge.svg?branch=main)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/security-scan.yml)

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

| Arquivo | Papel |
|---|---|
| [`ecr-push.sh`](ecr-push.sh) | Cria/garante o repositório ECR, liga scan on push e lifecycle, faz login, build multi-stage e push com tags `sha-*`, `latest` e semver |
| [`ecr-lifecycle-policy.json`](ecr-lifecycle-policy.json) | Expira imagens sem tag (1 dia) e mantém as 10 `sha-*` mais recentes |
| [`technova-api/Dockerfile`](technova-api/Dockerfile) | Multi-stage, usuário não-root, `HEALTHCHECK`, `apk upgrade` da base |
| [`.github/scripts/ai-review.js`](.github/scripts/ai-review.js) | Análise do diff do PR (15 regras), comentário em Markdown e exit code do gate |
| [`../.github/workflows/ai-review.yml`](../.github/workflows/ai-review.yml) | Dispara em PR, comenta (atualizando o mesmo comentário) e aplica o quality gate |
| [`../.github/workflows/security-scan.yml`](../.github/workflows/security-scan.yml) | `npm audit` das dependências de produção (workflow de segurança separado) |
| [`ia-cicd-analise.md`](ia-cicd-analise.md) | Análise: ECR × alternativas, tags, regras, prompt, gate, limitações |

> Os workflows ficam em `.github/workflows/` **na raiz** do repositório, porque é o único
> lugar em que o GitHub Actions os executa. O script de análise fica em `aula-09/.github/scripts/`.

## Como executar

Pré-requisitos: AWS CLI com as credenciais da sessão do Learner Lab (`us-east-1`), Docker e Git.

```bash
./aula-09/ecr-push.sh                       # publica sha-XXXXXXX e latest
git tag -a v1.3.0 -m "release" && ./aula-09/ecr-push.sh   # + 1.3.0, 1.3 e 1

# Rollback por tag
REG=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-east-1.amazonaws.com
aws ecr get-login-password --region us-east-1 | docker login -u AWS --password-stdin "$REG"
docker pull "$REG/technova-api:1.0.0" && docker run -d -p 3000:3000 "$REG/technova-api:1.0.0"

# AI review local
git diff main...HEAD > pr.diff && node aula-09/.github/scripts/ai-review.js pr.diff review.md
```

## Evidências

| Evidência | Onde |
|---|---|
| Repositório `technova-api` no console do ECR com as tags sha, latest e semver | [screenshots/ecr-console.png](screenshots/ecr-console.png) |
| `ecr-push.sh` concluído e rollback por tag (pull de `1.0.0` do ECR) | [screenshots/ecr-push-ok.png](screenshots/ecr-push-ok.png) · [evidencias/](evidencias/) |
| Scan on push: 4 CRITICAL e 27 HIGH na 1.1.0 → 0 na 1.2.0/1.2.1 | [evidencias/06-scan-e-imagens.txt](evidencias/06-scan-e-imagens.txt) |
| Comentário do AI review com achados | [PR #6](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/6) · [screenshots/ai-review-comment.png](screenshots/ai-review-comment.png) |
| Quality gate bloqueando o PR (check obrigatório na `main`) | [run 48632151968](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48632151968) · [screenshots/quality-gate-block.png](screenshots/quality-gate-block.png) |
| AI review aprovando (só 1 WARNING) e security scan verde | [PR #5](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/5) |

O PR #6 continua **aberto de propósito**: é o PR com problemas intencionais que o gate bloqueia.
