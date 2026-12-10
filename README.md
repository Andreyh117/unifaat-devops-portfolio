# Portfólio DevOps — UniFAAT 2026-2

[![CI Aula 08](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/ci-aula08.yml/badge.svg?branch=main)](https://github.com/Andreyh117/unifaat-devops-portfolio/actions/workflows/ci-aula08.yml)

**Aluno:** Andreyh Rodrigues de Souza
**RA:** 6325231
**Disciplina:** DevOps — Centro Universitário UniFAAT
**Professor:** Alexandre Tavares
**Semestre:** 2026-2

## Sobre

Repositório de atividades e projetos da disciplina de DevOps.
Aqui documento minha evolução desde os fundamentos de Git e Docker até pipelines completas de CI/CD.

## Estrutura

- `aula-01/` — Fundamentos de Git e Docker
- `aula-02/` — Docker Compose (API + PostgreSQL + Redis) e IA como copiloto
- `aula-03/` — Terraform + IAM
- `aula-04/` — VPC + EC2 Multi-AZ
- `aula-05/` — RDS e Remote State (S3 + DynamoDB)
- `aula-06/` — Terraform Modules (dev e staging)
- `aula-08/` — CI com GitHub Actions (lint → test → build)
- `aula-09/` — Amazon ECR (tags sha/latest/semver, scan) e AI review com quality gate
- `aula-10/` — Terraform GitOps (plan no PR, apply no merge) e CD com deploy na EC2

## Aprendizados

- Organizar mudanças em branches torna o histórico mais seguro e fácil de revisar.
- Commits pequenos, com mensagens no padrão Conventional Commits, deixam clara a evolução do projeto.
- Docker permite executar a aplicação no mesmo ambiente, independentemente do computador utilizado.
- Arquivos como `.gitignore` e `.dockerignore` evitam incluir dependências, credenciais e arquivos desnecessários.
