# Aula 08 — GitHub Actions e CI Pipelines

[![CI Aula 08](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/ci-aula08.yml/badge.svg?branch=main)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/ci-aula08.yml)

**Aluno:** Andreyh Rodrigues de Souza · **RA:** 6325231

Pipeline de CI da TechNova API (`technova-api/`), definido em
[`.github/workflows/ci-aula08.yml`](../.github/workflows/ci-aula08.yml).
O workflow fica na raiz do repositório porque o GitHub Actions só executa workflows de
`.github/workflows/` da raiz. Todos os passos rodam com `working-directory: aula-08/technova-api`.

## Pipeline

```
lint (ESLint) ──► test (Jest, matrix Node 18 e 20) ──► build (Docker + smoke test)
                                                        │
                       pr-comment (só em PR, roda mesmo com falha) ◄──┘
```

| Requisito | Onde |
|---|---|
| R1 — Multi-stage com `needs`, gatilhos `push`/`pull_request` | `ci-aula08.yml`: `test` precisa de `lint`; `build` precisa de `lint` e `test` |
| R2 — ESLint (`semi`, `quotes`, `no-unused-vars`) | [`technova-api/.eslintrc.json`](technova-api/.eslintrc.json); o CI usa `--max-warnings=0` |
| R3 — Jest com coverage | 9 testes em [`technova-api/__tests__/server.test.js`](technova-api/__tests__/server.test.js), cobrindo `/health` e `/api/orders` |
| R4 — Docker build | [`technova-api/Dockerfile`](technova-api/Dockerfile), imagem `technova-api:${{ github.sha }}` |
| R5 — Secret | `AWS_REGION` (valor fictício para o exercício), lido em `secrets.AWS_REGION` e mascarado no log |
| R6 — Badge | Topo deste arquivo e do README da raiz |
| R7 — Screenshots | [`screenshots/`](screenshots/) |
| B1 — Matrix | Node 18 e 20 |
| B2 — Cache | `setup-node` com `cache: npm` |
| B3 — Comentário no PR | Job `pr-comment`, que atualiza o mesmo comentário em vez de duplicar |
| B4 — Concurrency | `cancel-in-progress: true` por PR/branch |
| B5 — Smoke test | Container sobe, `/health` é checado com retentativas, container removido |

## Rodar localmente

```bash
cd aula-08/technova-api
npm ci
npm run lint
npm test
docker build -t technova-api:local .
docker run --rm -p 3000:3000 technova-api:local   # curl localhost:3000/health
```

## Respostas do TA

[`RESPOSTAS.md`](RESPOSTAS.md)

## Evidências

| Evidência | Execução / arquivo |
|---|---|
| Pipeline verde no `main` (push do merge) | [run 48628051405](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48628051405) · [screenshot](screenshots/screenshot-pipeline-passing.png) |
| Pipeline falhando (aspas duplas em `server.js`, commit `39f8a07`): lint ❌, test e build *skipped* | [run 48627431681](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48627431681) · [screenshot](screenshots/screenshot-pipeline-failing.png) |
| Correção (commit `4ec58ec`) e pipeline verde no PR | [run 48627721578](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/runs/48627721578) |
| Comentário automático no PR (B3), atualizado a cada push | [PR #4](https://github.com/Andreyh117/unifaat-devops-portfolio/pull/4) · [screenshot](screenshots/screenshot-pr-comment.png) |
| Secret `AWS_REGION` configurado e mascarado no log | [screenshot](screenshots/screenshot-secrets-configured.png), gerado com `gh secret list` e o log da run, porque a tela de Settings exige login |
| Cache hit (B2) | Log da run 48627721578: `Cache restored from key: node-cache-Linux-x64-npm-a3012a9b…` nos jobs de lint e nos dois testes |
