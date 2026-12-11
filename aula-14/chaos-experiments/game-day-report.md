# Game Day Report — TechNova

## Informações Gerais
- **Data:** 10/12/2026 (22h33, horário de Brasília)
- **Participante:** Andreyh Rodrigues de Souza — RA 6325231
- **Ambiente:** Docker local (`docker compose`, [`docker-compose.chaos.yml`](docker-compose.chaos.yml)), `restart: unless-stopped`, health checks a cada 5 s
- **Serviços testados:** technova-api 2.0.0 e technova-notifications 1.0.0 (código da [aula 13](../../aula-13/))
- **Execução:** automatizada por [`run-chaos.sh`](run-chaos.sh), que mede o RTO em milissegundos (sondagem de `/health` a cada 100–200 ms)
- **Saída bruta:** [`evidencias/chaos-run.txt`](evidencias/chaos-run.txt)

## Resumo Executivo

| Hipótese | Resultado | RTO Medido | Meta |
|----------|-----------|------------|------|
| H1: Container Recovery (crash do processo) | ✅ | **0,88 s** | < 30 s |
| H1': Container Recovery após `docker kill` | ❌ (não volta sozinho) | 0,82 s **após ação manual** | < 30 s |
| H2: Degradação Graceful | ✅ (com ressalva de latência) | N/A (resposta em 2,02 s) | API não falha |
| H3: Full System Recovery | ✅ | **1,36 s** | < 60 s |

## Detalhes dos Experimentos

### H1 — Container Kill Recovery
- Restart policy: `unless-stopped`
- Docker health check interval: 5 s
- **1a — `docker kill`:** falha às 22:33:04.602; três segundos depois, o container estava `exited` com `RestartCount=0`. **O Docker não reiniciou.** O daemon trata `docker kill` como parada **manual**, e `unless-stopped` não reinicia containers parados manualmente. A volta só aconteceu com `docker compose start` (HTTP 200 em 822 ms após o comando). **Hipótese refutada para esse tipo de falha.**
- **1b — crash real do processo (`kill -9` no `node`, equivalente a um OOM kill ou exceção fatal):** falha às 22:33:08.899; `/health` caiu para HTTP 000 e voltou com 200 às 22:33:09.777. **RTO medido: 0,879 s**, `RestartCount` 0 → 1. **Hipótese validada.**
- Comportamento observado: o reinício é quase instantâneo, porque a imagem é pequena e o Node sobe em menos de 1 s. A primeira tentativa de medir o 1b foi **inválida**: `kill -9` no PID 1 de dentro do container é ignorado pelo kernel. Corrigi com `init: true` (o `docker-init` vira o PID 1) e registrei a tentativa errada em [`evidencias/chaos-run-1-invalido.txt`](evidencias/chaos-run-1-invalido.txt).

### H2 — Degradação Graceful
- Comportamento do API quando notifications está down: `POST /orders` respondeu **HTTP 201**, com o pedido criado e gravado (aparece em `GET /orders`) e `notificationSent: false`. Não houve erro 500. Depois de restaurar o serviço (262 ms até o health 200), o pedido seguinte saiu com `notificationSent: true`.
- **Ressalva:** a resposta levou **2,02 s**, que é exatamente o timeout configurado (`NOTIFICATIONS_TIMEOUT_MS=2000`). Com o serviço parado, o nome DNS some da rede, e a API espera o timeout inteiro em **cada** pedido.
- Resiliência implementada: `try/catch` na chamada HTTP + `AbortSignal.timeout(2000)` (o pedido nunca falha por causa da notificação).
- Pattern: circuit breaker simplificado (*fail-safe*), mas sem "abrir o circuito": a dependência é testada a cada requisição.

### H3 — Full System Recovery
- Kill às 22:33:12.842 (`docker compose kill`) seguido de `docker compose up -d`; tudo de volta às 22:33:14.205.
- Ordem de recuperação: **technova-notifications primeiro (1,117 s), depois technova-api (1,363 s)**.
- Dependência entre serviços: a API não depende do notifications para responder ao `/health` (degradação graceful). Mesmo assim, ela voltou depois, porque a subida dos containers foi praticamente simultânea e o tempo de boot dos dois é parecido.
- **RTO total: 1,36 s** (meta: 60 s).

## Melhorias Identificadas

1. [ ] **Circuit breaker de verdade na API** (ex.: `opossum`): depois de N falhas, abrir o circuito e responder sem esperar o timeout de 2 s, com *half-open* para testar a volta. Elimina a latência extra do H2.
2. [ ] **Fila para notificações não enviadas** (outbox/SQS com retry): hoje o pedido com `notificationSent: false` nunca é notificado depois.
3. [ ] **Não depender só da restart policy:** o 1a mostrou que uma parada "manual" (um `docker kill` por engano, ou um operador) deixa o serviço fora até alguém agir. Em produção: orquestrador com estado desejado (ECS/Kubernetes) e alarme de health check que avise um humano.
4. [ ] **`init: true` / `tini` em todos os serviços:** repassa sinais corretamente (graceful shutdown com SIGTERM) e evita processos zumbis.
5. [ ] **Persistência:** os dois serviços guardam dados em memória. O H3 "recupera" o serviço, mas **perde todos os pedidos e notificações**. O RTO é ótimo, mas o RPO é total. Próximo passo: PostgreSQL (como na aula 05).
6. [ ] **Limite de memória** (`mem_limit: 256m`) e alerta, para provocar e medir um OOM real (INC-001).

## Lições Aprendidas

- **Medir derruba suposições:** "o Docker reinicia sozinho" só vale para crash do processo; para `docker kill`/`stop`, não. Sem o experimento, o runbook estaria errado.
- **O próprio experimento pode estar errado:** o primeiro `kill -9` "recuperou" em 132 ms porque nunca derrubou nada (PID 1 ignora o sinal). Sempre confirmar que a falha aconteceu (HTTP 000) antes de medir a volta.
- **Degradação graciosa tem custo:** não falhar não significa ser rápido. O timeout de 2 s vira a latência de cada pedido enquanto a dependência está fora.
- **RTO baixo não é RPO baixo:** voltar em 1,4 s com todos os dados perdidos não é recuperação completa.
