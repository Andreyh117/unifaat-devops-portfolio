# Runbook — Rollback da TechNova API (aula 10)

**Quando usar:** o deploy terminou, mas a nova versão está com defeito (erro funcional,
latência, health check intermitente), ou o health check do `cd.yml` falhou.

## 1. Escolher a versão de destino

```bash
aws ecr describe-images --repository-name technova-api --region us-east-1 \
  --query 'sort_by(imageDetails,&imagePushedAt)[].imageTags' --output table
```

Use uma tag **imutável na prática**: `sha-XXXXXXX` da última versão boa ou uma release
semver (`1.2.1`). Evite `latest`, porque ela aponta para a versão com defeito.

## 2. Opção A — pelo pipeline (preferida)

1. GitHub → **Actions** → **CD — TechNova API (aula 10)** → **Run workflow**.
2. Em `image_tag`, informe a tag (ex.: `1.2.1`) e confirme.
3. O pipeline pula lint, test e build e executa só o job **Deploy (Recreate) + health check**:
   confere que a tag existe no ECR, faz o login no ECR na EC2, depois `pull`, `stop`,
   `rm`, `run` e o health check com retry.
4. Confira o resumo do job e o comentário de deploy no commit.

Via CLI: `gh workflow run cd.yml -f image_tag=1.2.1`

## 3. Opção B — manual via SSH (se o GitHub Actions estiver indisponível)

```bash
IP=$(aws ec2 describe-instances --filters Name=tag:Name,Values=technova-aula10-api \
  Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
ssh -i ~/.ssh/technova-aula10-deploy ec2-user@$IP
```

Na EC2 (a role do `LabInstanceProfile` autoriza o ECR; **o login vem antes do pull**):

```bash
REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-east-1.amazonaws.com
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$REGISTRY"
docker pull "$REGISTRY/technova-api:1.2.1"        # pull ANTES de parar o atual
docker stop technova-api && docker rm technova-api
docker run -d --name technova-api --restart unless-stopped -p 3000:3000 "$REGISTRY/technova-api:1.2.1"
curl -fsS localhost:3000/health
```

## 4. Verificar

```bash
curl -fsS http://$IP:3000/health    # "version" deve ser a de destino
```

A partir da 1.3.1, o `/health` também mostra o `commit` gravado na imagem.

## 5. Depois do rollback

- Abrir uma issue com a tag ruim, o sintoma e o horário.
- Corrigir num PR. O próximo merge na `main` faz um deploy normal "para frente".
- Se a causa foi de infraestrutura, reverter o commit do Terraform (`git revert`) num PR:
  o plan mostra a reversão e o apply roda no merge. Nunca rodar `terraform apply` local.

## Registro de teste (10/12/2026)

| Passo | Execução | Resultado do `/health` |
|---|---|---|
| Deploy normal (push) | run 48635166100 | `{"version":"1.3.0","commit":"d337f2f…"}` |
| Rollback para `1.2.1` (opção A) | run 48635443396 | `{"version":"1.2.1"}` |
| Volta para `sha-d337f2f` (opção A) | run 48635635107 | `{"version":"1.3.0",…}` |
| Deploy da correção 1.3.1 (push) | run 48635987177 | `{"version":"1.3.1","commit":"1d6ddae…"}` |
