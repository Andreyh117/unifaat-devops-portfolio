#!/usr/bin/env bash
# Sobe os 2 serviços, espera os health checks, roda o E2E e derruba tudo.
set -uo pipefail
cd "$(dirname "$0")/.."

echo "=== Iniciando serviços ==="
docker compose up -d --build --wait || { docker compose logs; docker compose down; exit 1; }

echo "=== Verificando health checks ==="
for url in http://localhost:3000/health http://localhost:3001/health; do
  for i in $(seq 1 20); do curl -fsS "$url" >/dev/null && break; sleep 1; done
  curl -fsS "$url" || { docker compose down; exit 1; }; echo
done

echo "=== Rodando testes E2E ==="
(cd e2e && npm install --silent --no-audit --no-fund jest@29 >/dev/null && \
  API_URL=http://localhost:3000 NOTIFICATIONS_URL=http://localhost:3001 npx jest --runInBand --verbose)
EXIT_CODE=$?

echo "=== Parando serviços ==="
docker compose down
exit $EXIT_CODE
