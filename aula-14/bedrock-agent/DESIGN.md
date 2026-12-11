# DevOps Agent — Design Document

## Visão Geral
Agente autônomo, o **DevOps Guardian**, que governa o ciclo DevOps da TechNova via AWS Bedrock Agents. Ele revisa PRs, detecta drift de infraestrutura e gera runbooks, sempre com base nas ferramentas (action groups) e na knowledge base, e não em suposições.

## Arquitetura

```
GitHub Event (PR) → GitHub Actions (devops-agent-review.yml) → Bedrock Agent (Claude 3 Haiku)
                                   │                                    │  ↕ Knowledge Base (S3 + Titan Embeddings v2
                                   │                                    │                      + OpenSearch Serverless)
                                   │                                    ▼
                                   │                      Action Groups (Lambda, python3.12, LabRole)
                                   │                        ├─ pr-analyzer       → analyze_pr
                                   │                        ├─ drift-detector    → detect_drift
                                   │                        └─ runbook-generator → generate_runbook
                                   │                                    │
                                   └──── fallback: analyze_pr local ────┴──► Comentário no PR (atualizado a cada push)
```

## Action Groups

| Nome | Lambda | Trigger | Output |
|------|--------|---------|--------|
| PR Analyzer | `analyze_pr` | PR opened/synchronize | Comentário no PR com findings `arquivo:linha` e recomendação |
| Drift Detector | `detect_drift` | Schedule diário / PR com label `infra` (recebe `terraform show -json` de um plan `-refresh-only`) | Report no PR/issue com atributos alterados e remediação |
| Runbook Generator | `generate_runbook` | Issue com label `runbook-needed` | Runbook em Markdown (commit em `docs/runbooks/`) |

Contrato das 3 operações: [`schemas/api-schema.yaml`](schemas/api-schema.yaml) (OpenAPI 3.0). Cada action group recebe só a sua operação, o que reduz a chance de o modelo chamar a ferramenta errada.

## Knowledge Base
- **Fonte:** bucket S3 com os documentos de [`knowledge-base/`](knowledge-base/)
- **Conteúdo:** padrões de arquitetura, histórico de incidentes (incluindo os achados reais do Game Day) e políticas de deploy
- **Embedding:** Amazon Titan Text Embeddings v2
- **Vector Store:** OpenSearch Serverless

## Modelo
- **Foundation Model:** Claude 3 Haiku (`anthropic.claude-3-haiku-20240307-v1:0`): rápido e econômico para code review de diffs de até 50 KB
- **Fallback:** análise local com a própria Lambda `analyze_pr` (regex + parser de diff) se o Bedrock estiver indisponível. O pipeline nunca fica bloqueado por causa da IA.

## Permissões (Learner Lab)
- **Resource role do agente e execution role das Lambdas:** `LabRole` (`arn:aws:iam::<ACCOUNT_ID>:role/LabRole`), sem criar IAM
- **Invocação das Lambdas:** `aws_lambda_permission` restrita ao `source_arn` do agente e à conta
- **GitHub Actions:** credenciais temporárias da sessão do Lab nos secrets (OIDC seria o ideal, mas o Lab não permite criar o identity provider)

## Decisões de Design
1. **Lambdas separadas por action group** (responsabilidade única, deploy e teste independentes).
2. **Fallback local** para não bloquear pipelines se a AWS falhar. Na prática, foi o que aconteceu (ver "Estado no Learner Lab").
3. **Truncar diffs > 50 KB** para respeitar os limites de contexto (o resultado informa `truncated: true`).
4. **Conventional commits verificados no título do PR** (o commitlint valida também os commits).
5. **Findings com arquivo e linha:** o `analyze_pr` interpreta o diff unificado e analisa **só as linhas adicionadas**. Um problema que o PR apenas remove não gera alerta.
6. **Drift real em vez de simulado:** o `detect_drift` processa o JSON de um `terraform plan -refresh-only`. Sem plan, devolve o exemplo da aula marcado com `simulated: true`, para que o exemplo nunca seja confundido com um resultado real.
7. **Segredos nunca são repetidos na resposta:** só o arquivo, a linha e o tipo.

## Estado no Learner Lab (10/12/2026)
- `python test_local.py`: **todos os asserts passam** para as 3 Lambdas ([saída](evidencias/test_local-output.txt)).
- `terraform validate` do agente ([`terraform/`](terraform/)): **válido** (Lambdas, agente, 3 action groups, alias).
- **Primeira execução real no [PR #12](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/12):** o review apontou 10 findings `0.0.0.0/0`, todos em documentação e evidências (`.md`/`.txt`) que apenas **citam** o CIDR. Eram falsos positivos. A regra de CIDR passou a valer só para arquivos de código e infraestrutura (`.tf`, `.yml`, `.json`, `.js`, `.py`, `.sh`, Dockerfile), e o `test_local.py` ganhou um teste para isso (2b). Segredos continuam sendo procurados em qualquer arquivo.
- **Bedrock bloqueado nesta conta do Lab:** `bedrock:ListFoundationModels` retorna `AccessDeniedException` para a role `voclabs`. Por isso o `terraform apply` do agente **não foi executado**, e o workflow `devops-agent-review.yml` roda no modo fallback (a mesma Lambda `analyze_pr`), comentando no PR. Com acesso ao Bedrock, basta `terraform apply` e gravar os outputs `agent_id`/`agent_alias_id` nos secrets `BEDROCK_AGENT_ID`/`BEDROCK_AGENT_ALIAS_ID`.
