# Respostas — Questões do TA da Aula 08

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

## Questão 1 — O que dispara a execução de um workflow?

**Resposta: b)** Os eventos configurados no campo `on:` do YAML, como `push`, `pull_request` ou `workflow_dispatch`.

No `ci-aula08.yml` deste portfólio, o pipeline roda em `push` para `main`, em `pull_request` para `main` (os dois filtrados por `paths`, para não rodar quando outra aula muda) e manualmente por `workflow_dispatch`. A alternativa (a) descreve um `schedule` (cron), que só existe se for declarado. As alternativas (c) e (d) contradizem a ideia de CI, em que a verificação acontece sem depender de uma ação humana.

## Questão 2 — Função da keyword `needs`

**Resposta: c)** Cria dependência entre jobs: o job só executa se os jobs listados em `needs` passarem.

Sem `needs`, os jobs rodam em paralelo. No pipeline, `test` tem `needs: lint` e `build` tem `needs: [lint, test]`. Quando eu quebrei o lint de propósito, `test` e `build` ficaram como *skipped*, e nenhum minuto foi gasto construindo uma imagem de um código reprovado. O job `pr-comment` usa `if: always()` junto com `needs` justamente para rodar mesmo quando algo falha e conseguir reportar o resultado.

## Questão 3 — Onde guardar credenciais AWS

**Resposta: c)** Em GitHub Secrets (Settings → Secrets), referenciadas com `${{ secrets.NAME }}`.

O secret é cifrado no GitHub, não fica no histórico do Git e aparece como `***` nos logs. A alternativa (a) é o erro clássico: o GitHub **não** mascara nada que esteja commitado, e o `.env` fica no histórico mesmo depois de apagado. No pipeline, `AWS_REGION` vem de `secrets.AWS_REGION`, e o log da execução mostra o valor mascarado.

## Questão 4 — Propósito de environments com approval gates

**Resposta: b)** Garantir que deploys para ambientes sensíveis, como produção, só executem depois de uma aprovação humana.

Um job que declara `environment: production` fica pausado até um revisor aprovar. O environment também pode ter secrets próprios, que só são liberados depois da aprovação. Isso não acelera nada (a), não expõe secrets (c) e não replica repositórios (d). É uma trava de governança, coerente com a separação entre Continuous Delivery (com aprovação) e Continuous Deployment (sem aprovação).
