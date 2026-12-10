#!/usr/bin/env bash
# Cria (uma vez) o bucket S3 do state remoto da aula 10: versionado, cifrado e privado.
# Idempotente. O lock usa o use_lockfile do próprio S3, sem DynamoDB.
set -euo pipefail
BUCKET="technova-tfstate-6325231-aula10"
REGION="us-east-1"

if aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  echo "Bucket $BUCKET já existe"
else
  aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" >/dev/null
  echo "Bucket $BUCKET criado"
fi
aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption --bucket "$BUCKET" \
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-tagging --bucket "$BUCKET" \
  --tagging 'TagSet=[{Key=Project,Value=technova-aula10},{Key=RA,Value=6325231},{Key=Purpose,Value=terraform-state}]'
echo "Versionamento, cifragem AES256, bloqueio público e tags aplicados em $BUCKET"
