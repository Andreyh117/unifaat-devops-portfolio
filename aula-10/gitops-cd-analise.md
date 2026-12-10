# GitOps e CD — Análise da Aula 10

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

## 1. Fluxo GitOps: plan no PR, apply no merge

```
branch → PR ──► terraform-plan.yml: fmt -check, init, validate, plan → comentário no PR
                (destroy detectado? exige o label allow-destroy)
merge na main ──► terraform-apply.yml: init + apply -auto-approve (state no S3 com lock)
```

- **Plan no PR:** o revisor aprova a *mudança real* na AWS (o que será criado, alterado
  ou destruído), e não só o código. No PR #7 o comentário mostrou
  `Plan: 8 to add, 0 to change, 0 to destroy` antes de qualquer recurso existir. O
  comentário é **atualizado** a cada push (o PR #7 teve 2 execuções e um único comentário).
- **Apply no merge:** o merge é a aprovação. Ninguém roda `terraform apply` na máquina
  local, e o histórico do Git vira o histórico da infraestrutura. Execução real:
  run 48634584975, `Apply complete! Resources: 8 added`.
- **State remoto:** o apply roda num runner efêmero, então o state precisa ficar fora
  dele. Uso o bucket S3 `technova-tfstate-6325231-aula10` (versionado, cifrado e
  privado) com `use_lockfile = true`: lock nativo do S3, sem a tabela DynamoDB da aula 05.
  O bucket é criado pelo `bootstrap-backend.sh` via CLI, porque o Learner Lab nega
  `s3:GetBucketObjectLockConfiguration`, que o recurso `aws_s3_bucket` consulta.
- **Concurrency** `terraform-aula10` compartilhada entre apply e destroy: dois applies
  nunca correm juntos.

## 2. Autenticação no Learner Lab e por que OIDC seria o ideal

O GitHub Actions usa as **3 credenciais da sessão do Lab** como secrets
(`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`) em
`aws-actions/configure-aws-credentials@v4`.

| | Learner Lab (implementado) | Produção (referência) |
|---|---|---|
| Credencial | Chaves temporárias copiadas para secrets | Nenhuma chave guardada |
| Como o runner autentica | Secrets | Token OIDC do GitHub trocado por uma role (`AssumeRoleWithWebIdentity`) |
| Validade | Expira com a sessão do Lab; os secrets precisam ser regravados a cada sessão | Credencial de minutos, emitida a cada execução |
| Escopo | Tudo que a role `voclabs` permite | Role com permissões mínimas, condicionada ao repositório/branch |

O OIDC exige criar um *OIDC identity provider* e uma role IAM, e o Lab **bloqueia a
criação de IAM**. Por isso não há `oidc.tf` nesta entrega.

Mesmo dentro do Lab, uma decisão reduz a exposição: a **EC2 não recebe nenhuma
credencial**. Ela usa o `LabInstanceProfile`, e o `aws ecr get-login-password` do deploy
roda com a role da própria instância.

## 3. Estratégia Recreate

```
login ECR → docker pull (imagem nova) → docker stop → docker rm → docker run → health check
```

| Prós | Contras |
|---|---|
| Simples: um container, sem balanceador | **Downtime** entre o `stop` e o novo container responder (≈ 5–10 s aqui) |
| Nunca há duas versões atendendo ao mesmo tempo (bom para mudanças de schema incompatíveis) | Se a nova versão falhar, o serviço fica fora até o rollback |
| Barato: 1 EC2 `t3.micro` | Não testa a nova versão com tráfego real antes da troca |

**Quando usar:** ambientes de dev/staging, serviços internos com janela de manutenção, ou
quando versões diferentes não podem coexistir. Para a API de pedidos em produção com SLA,
Blue/Green ou Canary (aula 11) são mais adequados.

O `docker pull` acontece **antes** do `stop`: se o pull falhar (tag inexistente, ECR
fora), o container antigo continua no ar.

## 4. Continuous Delivery × Continuous Deployment

| | Continuous Delivery | Continuous Deployment |
|---|---|---|
| Até onde é automático | Até um artefato pronto para produção | Até produção |
| Gatilho do deploy | Decisão humana (botão, aprovação) | O próprio merge na `main` |
| Neste repositório | Terraform: o merge do PR (com plan revisado) é a aprovação humana | `cd.yml`: push na `main` → deploy sem intervenção |

O `cd.yml` é **Continuous Deployment**. Para transformá-lo em *Delivery*, bastaria
adicionar um revisor obrigatório ao environment `production`, que o job `deploy` já usa.
Não liguei essa opção para manter o pipeline 100% automático, como pede o TF.

## 5. Rollback

Procedimento completo e testado em [`docs/runbook-rollback.md`](docs/runbook-rollback.md).
Resumo: **Actions → CD — TechNova API (aula 10) → Run workflow → `image_tag`** com uma tag
já publicada no ECR. O pipeline pula lint, test e build e faz só o deploy, com login no
ECR antes do pull, e o health check.

Testado em 10/12/2026: deploy da `1.3.0` → rollback para `1.2.1` (run 48635443396,
health `{"version":"1.2.1"}`) → volta para `sha-d337f2f` (run 48635635107).

## 6. Limitações e o que eu melhoraria

- **Bug real encontrado no teste de rollback:** o deploy passava `APP_COMMIT=${{ github.sha }}`
  ao container. No rollback por `workflow_dispatch`, esse é o commit **atual da main**, não o
  da imagem implantada. O `/health` mentiria sobre a versão em produção. A correção (PR #10)
  grava o commit **na imagem** com `--build-arg` no build. Validação: `1.3.1` com
  `commit = 1d6ddae…`, igual ao HEAD da `main` que a gerou.
- **SSH aberto para 0.0.0.0/0:** os runners hospedados do GitHub não têm IP fixo. O AI
  review da aula 09 sinalizou isso como WARNING no PR #7, e a decisão consciente fica
  registrada aqui. Melhorias: SSM Session Manager / `ssm send-command` (sem porta 22) ou
  runner self-hosted dentro da VPC.
- **Credenciais do Lab expiram:** se a sessão acabar, plan, apply e deploy falham com
  `ExpiredToken` até os 3 secrets serem regravados. Em produção, OIDC resolve.
- **Downtime do Recreate e instância única:** sem ALB e sem Auto Scaling, a EC2 é um ponto
  único de falha.
- **HTTP sem TLS na porta 3000:** em produção, ALB com certificado do ACM.
- **Plan × apply:** o apply recalcula o plan no merge, em vez de aplicar o arquivo revisado
  no PR. Se a AWS mudar entre os dois, o que é aplicado pode diferir do revisado. Melhoria:
  guardar o `tfplan` como artefato e aplicar exatamente ele.
- **Node 20 nas actions:** as annotations avisam que `checkout@v4`, `setup-node@v4` e
  outras rodam forçadas em Node 24. O próximo passo é atualizar para as majors novas.
