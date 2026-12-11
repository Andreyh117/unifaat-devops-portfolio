#!/bin/bash
set -euxo pipefail
exec > >(tee /var/log/user-data.log) 2>&1

# Docker (o Amazon Linux 2023 já traz a AWS CLI v2)
dnf install -y docker
systemctl enable --now docker

# Login no Amazon ECR com as credenciais do LabInstanceProfile (nenhuma chave na instância)
ECR_REGISTRY=$(echo "${docker_image}" | cut -d'/' -f1)
for i in $(seq 1 10); do
  aws ecr get-login-password --region ${aws_region} \
    | docker login --username AWS --password-stdin "$${ECR_REGISTRY}" && break
  sleep 6
done

docker pull ${docker_image}
docker run -d \
  --name technova-notifications \
  --restart unless-stopped \
  -p ${service_port}:${service_port} \
  -e NODE_ENV=production \
  -e PORT=${service_port} \
  -e DEPLOY_ENV=${environment} \
  ${docker_image}
