# Como contribuir

Este repositório é o portfólio DevOps da disciplina (UniFAAT 2026-2). As regras abaixo valem para qualquer mudança.

## Fluxo

1. Crie uma branch a partir da `main`: `feat/aula-XX-descricao`, `fix/...`, `docs/...`.
2. Faça commits pequenos no padrão **Conventional Commits** (ver abaixo).
3. Abra um Pull Request para a `main` preenchendo o [template](.github/pull_request_template.md).
4. Aguarde os checks obrigatórios e a revisão do [CODEOWNER](.github/CODEOWNERS).
5. Resolva todas as conversas e faça o merge. Push direto na `main` é bloqueado.

## Proteção da `main`

| Regra | Por quê |
|---|---|
| PR obrigatório com 1 aprovação | Nenhuma mudança entra sem outro par de olhos |
| Aprovações antigas são descartadas a cada novo push | A aprovação vale para o código revisado, não para o que veio depois |
| Revisão do CODEOWNER | Infra, pipelines e governança passam por quem é responsável |
| Checks obrigatórios: `AI Review (quality gate)` e `Conventional Commits` | Bloqueiam segredos, problemas de segurança e mensagens fora do padrão |
| Conversas resolvidas antes do merge | Nenhum comentário de revisão é ignorado |

## Conventional Commits

Formato: `tipo(escopo opcional): descrição no imperativo`

| Tipo | Uso |
|---|---|
| `feat` | Nova funcionalidade |
| `fix` | Correção de bug |
| `docs` | Só documentação |
| `ci` | Pipelines (GitHub Actions) |
| `build` | Docker, dependências |
| `refactor` | Mudança sem alterar comportamento |
| `test` | Testes |
| `chore` | Manutenção |
| `perf`, `style`, `revert` | Os demais tipos do padrão |

Exemplos:

```bash
git commit -m "feat(chaos): adicionar script de game day"
git commit -m "docs(governance): criar CODEOWNERS e PR template"
git commit -m "ci(agent): workflow de review automático com o DevOps Guardian"
```

Validação local (opcional):

```bash
npx --yes -p @commitlint/cli -p @commitlint/config-conventional commitlint --from origin/main
```

No CI, o workflow [`commitlint.yml`](.github/workflows/commitlint.yml) valida o **título do PR** e os **commits do PR**.

## Segurança

- Nunca commitar `.env`, chaves, `*.tfstate` ou `terraform.tfvars` com segredos (o `.gitignore` já cobre).
- Credenciais da AWS só nos GitHub Secrets (sessão do Learner Lab: regravar a cada sessão).
- Imagens publicadas com tag imutável (`sha-*`); nada de `latest` em produção.
