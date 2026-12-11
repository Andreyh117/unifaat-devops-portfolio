#!/usr/bin/env bash
# Executa os 3 experimentos de Chaos Engineering e mede o RTO com precisão de milissegundos.
# Uso: ./run-chaos.sh  (a partir de aula-14/chaos-experiments)
set -uo pipefail
cd "$(dirname "$0")"
COMPOSE="docker compose -f docker-compose.chaos.yml"
API=http://localhost:3000
NOTIF=http://localhost:3001

now_ms() { date +%s%3N; }
hora()   { date +%H:%M:%S.%3N; }
code()   { curl -s -o /dev/null -m 2 -w '%{http_code}' "$1" 2>/dev/null || true; }

# Espera até a URL responder 200; imprime o tempo em ms desde $2 (timeout 120 s)
espera_200() {
  local url=$1 inicio=$2
  for _ in $(seq 1 1200); do
    [ "$(code "$url")" = 200 ] && { echo $(( $(now_ms) - inicio )); return 0; }
    sleep 0.1
  done
  echo "TIMEOUT"; return 1
}

echo "### Setup"
$COMPOSE up -d --build --wait >/dev/null 2>&1 || { echo "falha ao subir"; exit 1; }
echo "api: $(curl -s $API/health)"
echo "notifications: $(curl -s $NOTIF/health)"
echo

echo "### Experimento 1 — Container Kill + Recovery (hipótese: RTO < 30 s)"
CID=$($COMPOSE ps -q technova-notifications)
echo "Restart policy: $(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' "$CID")"
echo "1a) docker kill (SIGKILL pelo daemon)"
T0=$(now_ms); echo "  Hora da falha: $(hora)"
docker kill "$CID" >/dev/null
sleep 3
echo "  Estado 3 s depois: $(docker inspect -f '{{.State.Status}} (restarts={{.RestartCount}})' "$CID")"
if [ "$(code $NOTIF/health)" != 200 ]; then
  echo "  -> Não voltou sozinho: o Docker trata 'docker kill' como parada manual e a policy"
  echo "     unless-stopped NÃO reinicia. Recuperação exige ação humana:"
  T1=$(now_ms); $COMPOSE start technova-notifications >/dev/null 2>&1
  R=$(espera_200 $NOTIF/health "$T1"); echo "  'docker compose start' até HTTP 200: ${R} ms"
fi
echo "1b) crash real do processo node (kill -9, como um OOM kill ou exceção fatal)"
CID=$($COMPOSE ps -q technova-notifications)
R0=$(docker inspect -f '{{.RestartCount}}' "$CID")
T0=$(now_ms); echo "  Hora da falha: $(hora)"
docker exec "$CID" sh -c 'kill -9 $(pidof node)'
# confirma que caiu antes de medir a volta
for _ in $(seq 1 50); do [ "$(code $NOTIF/health)" != 200 ] && break; sleep 0.05; done
echo "  Health logo após o kill: HTTP $(code $NOTIF/health)"
R1=$(espera_200 $NOTIF/health "$T0")
echo "  Hora da recuperação: $(hora)"
echo "  RTO (crash do processo -> HTTP 200): ${R1} ms  | RestartCount: ${R0} -> $(docker inspect -f '{{.RestartCount}}' "$CID")"
echo

echo "### Experimento 2 — Degradação Graceful (notifications parado)"
$COMPOSE stop technova-notifications >/dev/null 2>&1
echo "  notifications /health: HTTP $(code $NOTIF/health)"
RESP=$(curl -s -m 10 -w '\nHTTP %{http_code} em %{time_total}s' -X POST $API/orders \
  -H 'Content-Type: application/json' -d '{"product":"Teste Resilience","quantity":1}')
echo "  POST /orders -> $RESP"
echo "  GET /orders (pedido gravado?): $(curl -s $API/orders | grep -o 'Teste Resilience' | head -1)"
$COMPOSE start technova-notifications >/dev/null 2>&1
T0=$(now_ms); R2=$(espera_200 $NOTIF/health "$T0"); echo "  notifications restaurado em ${R2} ms"
RESP=$(curl -s -X POST $API/orders -H 'Content-Type: application/json' -d '{"product":"Pos restauracao","quantity":1}')
echo "  POST /orders após restaurar -> $RESP"
echo

echo "### Experimento 3 — Full System Kill + Recovery (hipótese: RTO < 60 s)"
T0=$(now_ms); echo "  Kill: $(hora)"
$COMPOSE kill >/dev/null 2>&1
$COMPOSE up -d >/dev/null 2>&1
PRIMEIRO=""; A=""; N=""
while :; do
  CA=$(code $API/health); CN=$(code $NOTIF/health)
  [ "$CA" = 200 ] && [ -z "$A" ] && A=$(( $(now_ms) - T0 )) && PRIMEIRO=${PRIMEIRO:-technova-api}
  [ "$CN" = 200 ] && [ -z "$N" ] && N=$(( $(now_ms) - T0 )) && PRIMEIRO=${PRIMEIRO:-technova-notifications}
  [ -n "$A" ] && [ -n "$N" ] && break
  [ $(( $(now_ms) - T0 )) -gt 120000 ] && { echo "  TIMEOUT"; break; }
  sleep 0.2
done
echo "  RECOVERED: $(hora)"
echo "  notifications 200 em ${N} ms | api 200 em ${A} ms | primeiro: ${PRIMEIRO}"
echo "  RTO total: $(( (A > N ? A : N) )) ms"
echo
echo "### Estado final"
$COMPOSE ps --format 'table {{.Service}}\t{{.Status}}'
