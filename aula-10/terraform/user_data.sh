#!/bin/bash
# Prepara a EC2 para receber deploys do cd.yml: Docker instalado e ativo.
# O container da API é criado pelo pipeline de CD (estratégia Recreate), não aqui.
set -euxo pipefail
dnf install -y docker
systemctl enable --now docker
usermod -aG docker ec2-user
