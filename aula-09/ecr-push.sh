#!/usr/bin/env bash
# Build e push da TechNova API para o Amazon ECR (AWS Academy Learner Lab).
# Tags: sha-<commit> e latest sempre; 1.2.3, 1.2 e 1 quando o HEAD tem a git tag v1.2.3.
# Uso: ./ecr-push.sh            (a partir de qualquer pasta do repositório)
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
REPO="technova-api"
CONTEXTO="$(cd "$(dirname "$0")/technova-api" && pwd)"

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com"
ECR_URI="$REGISTRY/$REPO"

SHA_TAG="sha-$(git -C "$CONTEXTO" rev-parse --short=7 HEAD)"
TAGS=("$SHA_TAG" "latest")

# Semver só quando o commit atual tem uma tag vX.Y.Z exata.
if GIT_TAG=$(git -C "$CONTEXTO" describe --tags --exact-match --match 'v[0-9]*.[0-9]*.[0-9]*' HEAD 2>/dev/null); then
  VERSAO="${GIT_TAG#v}"
  if [[ "$VERSAO" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
    TAGS+=("$VERSAO" "${BASH_REMATCH[1]}.${BASH_REMATCH[2]}" "${BASH_REMATCH[1]}")
  fi
fi

echo "==> Garantindo o repositório ECR $REPO em $REGION (idempotente)..."
if ! aws ecr describe-repositories --repository-names "$REPO" --region "$REGION" >/dev/null 2>&1; then
  aws ecr create-repository --repository-name "$REPO" --region "$REGION" \
    --image-scanning-configuration scanOnPush=true \
    --image-tag-mutability MUTABLE >/dev/null
  echo "    repositório criado"
fi
# Scan de vulnerabilidades a cada push e lifecycle policy (reaplicados a cada execução).
aws ecr put-image-scanning-configuration --repository-name "$REPO" --region "$REGION" \
  --image-scanning-configuration scanOnPush=true >/dev/null
aws ecr put-lifecycle-policy --repository-name "$REPO" --region "$REGION" \
  --lifecycle-policy-text "file://$(dirname "$0")/ecr-lifecycle-policy.json" >/dev/null

echo "==> Login no ECR ($REGISTRY)..."
aws ecr get-login-password --region "$REGION" \
  | docker login --username AWS --password-stdin "$REGISTRY"

echo "==> Build multi-stage de $CONTEXTO..."
# --provenance=false: publica um manifesto único. Com o padrão do BuildKit, o ECR recebe um
# image index com atestações (aparecem como imagens <untagged>) e o resultado do scan fica
# no manifesto filho, não na tag.
docker build --provenance=false -t "$REPO:local" "$CONTEXTO"

echo "==> Push das tags: ${TAGS[*]}"
for TAG in "${TAGS[@]}"; do
  docker tag "$REPO:local" "$ECR_URI:$TAG"
  docker push --quiet "$ECR_URI:$TAG"
done

echo "==> Pronto! Imagens publicadas:"
printf '    %s\n' "${TAGS[@]/#/$ECR_URI:}"
