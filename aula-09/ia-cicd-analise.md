# IA no CI/CD — Análise da Aula 09

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

## 1. Por que o Amazon ECR

| | Amazon ECR | ghcr.io | Docker Hub |
|---|---|---|---|
| Onde a imagem fica | Na mesma conta e região da infra (`us-east-1`) | GitHub | Docker Inc. |
| Autenticação na EC2 | Credenciais da sessão/role da AWS | PAT do GitHub na instância | Usuário e token do Docker Hub |
| Scan de vulnerabilidades | Nativo (`scanOnPush`) | Depende de ferramenta externa | Pago para repositórios privados |
| Limite de pull | Sem rate limit para a própria conta | — | Rate limit para anônimo/free |
| Lifecycle (limpeza) | Nativo | Manual/API | Manual |

A EC2 das próximas aulas vai fazer `docker pull` com a própria identidade da AWS, sem
guardar um token de outro serviço na instância. Por isso o ECR é a escolha natural.

**Restrições do AWS Academy Learner Lab que moldaram o script:**

- Credenciais temporárias (`aws_session_token`) que expiram a cada sessão. Por isso o
  fluxo confiável é o **`ecr-push.sh` local**, e um push pelo GitHub Actions exigiria
  atualizar 3 secrets a cada sessão.
- Não é possível criar usuário IAM, role nem OIDC provider para o GitHub. A autenticação
  usa a identidade da sessão (`voclabs`).
- Região fixa `us-east-1`. Bedrock indisponível, então o review usa regras (seção 3).

## 2. Estratégia de tags

| Tag | Quando | Para quê |
|---|---|---|
| `sha-XXXXXXX` | Todo push | Rastreabilidade: liga a imagem a um commit exato. Nunca é reaproveitada. |
| `latest` | Todo push | Conveniência para ambientes de teste. Não usar em produção, porque muda. |
| `1.2.0`, `1.2`, `1` | Quando o HEAD tem a git tag `v1.2.0` | Comunicação de release: `1.2` recebe correções, `1` recebe a última versão compatível. |

O semver vem **da git tag**, não de um número digitado no script. Assim a versão da
imagem e a do código não divergem. Publicado de fato: `1.0.0`, `1.1.0`, `1.2.0` e `1.2.1`, e as
tags móveis `1.2` e `1` acompanharam a última release.

**Rollback por tag (executado):** com as imagens locais removidas, `docker pull` de
`latest` e de `1.0.0` direto do ECR. O `/health` de cada container respondeu a sua versão
(`1.1.0`, que era a `latest` naquele momento, e `1.0.0`). Voltar uma versão é só trocar a tag no `docker run`.

**Duas lições reais desta aula:**

1. **Image index e `<untagged>`.** O `docker build` com BuildKit publica, por padrão, um
   *image index* com um manifesto de atestação (provenance). No ECR isso apareceu como
   várias imagens `<untagged>`, e o resultado do scan ficou no manifesto filho, que não
   era encontrado pela tag. A correção foi `--provenance=false`.
2. **O scan mostrou CVEs da imagem base.** A `1.1.0` tinha **4 CRITICAL e 27 HIGH**,
   todas em pacotes do Alpine (openssl 3.5.6, zlib, musl e busybox), não no código. A
   `node:20-alpine` não é mais reconstruída, porque o Node 20 saiu de suporte em 04/2026.
   Com `apk upgrade --no-cache` no estágio de runtime, a `1.2.0` ficou com **0
   achados**. Próximo passo: migrar para `node:22-alpine` ou `node:24-alpine`.

O `npm audit` do workflow de segurança também encontrou `body-parser < 1.20.9` (HIGH,
DoS), corrigido com `npm audit fix` no lock file.

**Lifecycle policy** (`ecr-lifecycle-policy.json`): imagens sem tag expiram em 1 dia, e
só as 10 `sha-*` mais recentes são mantidas. Releases semver nunca expiram.

## 3. O que o AI review verifica

Script: [`.github/scripts/ai-review.js`](.github/scripts/ai-review.js). Analisa só as
**linhas adicionadas** do diff do PR, com o número da linha no arquivo novo. São 15
regras:

| Severidade | Regras |
|---|---|
| 🔴 CRITICAL (bloqueia) | secret hardcoded · access key AWS (`AKIA`/`ASIA`) · chave privada · `eval()` · `new Function()` · SQL injection (concatenação/template em `query`) · command injection (`exec` com interpolação) · TLS desabilitado (`rejectUnauthorized: false`) |
| 🟡 WARNING (informa) | `console.log` fora de testes · `catch` vazio · `0.0.0.0` / `0.0.0.0/0` · URL `http://` externa · `FROM` sem tag fixa no Dockerfile |
| 🔵 INFO (sugere) | `TODO`/`FIXME`/`HACK` · declaração com `var` |

Ficam fora da análise: arquivos de lock (gerados) e o próprio `ai-review.js`. Um falso
positivo consciente pode ser suprimido terminando a linha com `ai-review-ignore`, e
isso fica visível no diff para o revisor humano.

## 4. Prompt / lógica da análise

O Bedrock não está disponível no Learner Lab, então a "IA" é a função `analisarLinha()`
aplicando as regras acima. Se o review rodasse em uma conta com Bedrock, essa função
seria trocada por uma chamada ao modelo com este prompt:

```text
Você é revisor de código da TechNova. Analise APENAS as linhas adicionadas do diff abaixo.
Para cada problema devolva JSON: {arquivo, linha, severidade, problema, sugestao}.
Severidades:
- CRITICAL: segredo exposto, injeção (SQL, comando, código), TLS desabilitado,
  quebra de autenticação/autorização.
- WARNING: erro silenciado, log de depuração, exposição de rede, imagem sem versão fixa.
- INFO: legibilidade e boas práticas.
Não invente arquivos nem linhas que não estejam no diff. Se não houver problemas, devolva [].
<diff>
...
</diff>
```

A saída JSON passaria pelo mesmo `gerarComentario()` e pelo mesmo gate. O gate continua
**determinístico**: a decisão de bloquear depende de existir um CRITICAL, não de um
texto livre do modelo.

## 5. Quality gate: lógica de decisão

```
achados CRITICAL > 0  ->  script sai com 1  ->  step "Quality gate" falha  ->  check vermelho  ->  merge bloqueado
só WARNING / INFO     ->  script sai com 0  ->  check verde, comentário informativo
erro do script (2+)   ->  job falha por erro, não por achado (não é confundido com o gate)
```

O check **AI Review (quality gate)** é exigido na proteção da branch `main`. Assim, um PR
com CRITICAL não pode ser mergeado pela interface. Por que CRITICAL bloqueia e WARNING
não: um segredo vazado ou uma injeção custam caro e são irreversíveis depois do merge
(o segredo fica no histórico). Já um `console.log` é dívida técnica que um humano pode
aceitar conscientemente.

O comentário no PR é **atualizado** a cada novo push (marcador
`<!-- ai-review-technova -->`), em vez de empilhar comentários.

## 6. Quando confiar na IA e quando exigir review humano

**Confiar no automático:** padrões objetivos e baratos de verificar, como segredos,
`eval`, TLS desligado e imagem sem tag. O custo de um falso positivo é baixo (o autor
justifica ou suprime), e o de um falso negativo é alto.

**Exigir humano:** regra de negócio, desenho de API, autorização ("este usuário pode
ver este pedido?"), migrações de banco, mudanças de infraestrutura (Terraform) e qualquer
PR em que o review automático foi suprimido com `ai-review-ignore`. O review
automatizado **antecede** o humano, mas não o substitui.

## 7. Limitações identificadas

- **Falsos positivos reais, encontrados ao testar o script no próprio PR:** a regra de
  secret, ampliada para pegar `dbPassword`, passou a casar com `"js-tokens": "^4.0.0"` do
  `package-lock.json`, e o script acusou a si mesmo por conter o texto `eval(` nas
  mensagens. A correção foi excluir lock files e o próprio script.
- **Falso positivo real em produção (PR #7, aula 10):** mesmo depois disso, a regra de
  secret bloqueou um PR de Terraform por causa de `http_tokens = "required"` (IMDSv2 da
  EC2). `\w*token\w*` casava com qualquer identificador que *contivesse* "token". A regra
  passou a exigir que a palavra-chave **termine** o identificador (`dbPassword`,
  `JWT_SECRET` e `githubToken` continuam detectados). É o tipo de caso que só aparece
  quando o review roda em código real de outra natureza (HCL, não JS).
- **Falso negativo real:** a primeira versão da regra de secret não pegava
  `const dbPassword = "..."`, porque `\bpassword` não casa dentro de `dbPassword`. O teste
  com um diff de exemplo revelou isso antes do primeiro PR.
- **Contexto limitado:** só a linha adicionada é vista. Um `query(sql)` em que `sql` foi
  montado três linhas antes com concatenação passa despercebido. Um modelo de linguagem
  com o hunk inteiro ajudaria aqui.
- **Sem semântica:** a regra não sabe se `0.0.0.0` está num Security Group público
  (problema) ou no `listen` de um container (normal).
- **Regex é contornável:** `const k = 'AK' + 'IA...'` passa. O review não substitui o
  secret scanning do GitHub nem a rotação de credenciais.
