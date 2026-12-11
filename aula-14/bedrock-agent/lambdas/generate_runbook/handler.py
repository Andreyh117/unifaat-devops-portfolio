"""Action group "Runbook Generator": geração de runbooks operacionais."""
import json
from datetime import datetime, timezone

PORTAS = {'technova-api': 3000, 'technova-notifications': 3001}
TEMPO = {'critical': '5-10 minutos', 'high': '5-15 minutos', 'medium': '15-30 minutos', 'low': '30-60 minutos'}
ESCALACAO = {'critical': 'Acionar o on-call imediatamente e abrir incidente P1',
             'high': 'Acionar o on-call se não resolver em 15 min (P2)',
             'medium': 'Abrir chamado para o time no próximo horário útil (P3)',
             'low': 'Registrar no backlog (P4)'}


def gerar(scenario, severity, services):
    severity = (severity or 'medium').lower()
    if severity not in TEMPO:
        severity = 'medium'
    service = services[0] if services else 'technova-notifications'
    porta = PORTAS.get(service, 3001)
    texto = scenario.lower()

    steps = [
        {'action': 'Verificar status do serviço',
         'command': f'docker ps -a --filter name={service}',
         'expectedResult': 'Identificar o estado atual do container (Up/Exited/Restarting)', 'rollback': 'N/A'},
        {'action': 'Verificar logs recentes',
         'command': f'docker logs --tail 50 {service}',
         'expectedResult': 'Identificar a causa raiz (erro, OOM, timeout de dependência)', 'rollback': 'N/A'},
    ]
    if 'mem' in texto or 'oom' in texto:
        steps.append({'action': 'Confirmar OOM kill e consumo de memória',
                      'command': f"docker inspect -f '{{{{.State.OOMKilled}}}} {{{{.RestartCount}}}}' {service} && docker stats --no-stream {service}",
                      'expectedResult': 'OOMKilled=true ou memória perto do limite', 'rollback': 'N/A'})
    if 'deploy' in texto or 'versão' in texto or 'versao' in texto or 'release' in texto:
        steps.append({'action': 'Rollback para a última imagem estável',
                      'command': 'gh workflow run notifications-cd.yml -f action=deploy -f image_tag=<sha-anterior>',
                      'expectedResult': 'CD conclui com health check OK na versão anterior',
                      'rollback': 'Reimplantar a tag que estava no ar'})
    steps += [
        {'action': 'Reiniciar o serviço',
         'command': f'docker restart {service}',
         'expectedResult': 'Container em estado Running (healthy)', 'rollback': f'docker stop {service}'},
        {'action': 'Validar o health check',
         'command': f'curl -f http://localhost:{porta}/health',
         'expectedResult': 'HTTP 200', 'rollback': ESCALACAO[severity]},
    ]
    for i, step in enumerate(steps, 1):
        step['order'] = i

    return {
        'title': f'Runbook: {scenario}',
        'severity': severity,
        'affectedServices': services,
        'estimatedTime': TEMPO[severity],
        'generatedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'steps': steps,
        'escalation': ESCALACAO[severity],
        'prevention': [
            'Configurar alertas de memória (threshold 80%) e limite de memória no container',
            'Implementar graceful shutdown (SIGTERM) e init como PID 1',
            'Health check com intervalo curto e restart policy',
            'Documentar no postmortem e atualizar a knowledge base',
        ],
    }


def to_markdown(rb):
    out = [f"# {rb['title']}", '', f"**Severidade:** {rb['severity']} · **Tempo estimado:** {rb['estimatedTime']}",
           f"**Serviços:** {', '.join(rb['affectedServices'])}", '', '## Passos', '']
    for s in rb['steps']:
        out += [f"{s['order']}. **{s['action']}**", f"   ```bash\n   {s['command']}\n   ```",
                f"   Esperado: {s['expectedResult']} · Se falhar: {s['rollback']}"]
    out += ['', '## Escalação', '', rb['escalation'], '', '## Prevenção', '']
    out += [f'- {p}' for p in rb['prevention']]
    return '\n'.join(out)


def lambda_handler(event, context):
    parameters = extract_parameters(event)
    services = parameters.get('affectedServices', 'technova-notifications')
    if isinstance(services, str):
        services = [s.strip() for s in services.split(',') if s.strip()]
    runbook = gerar(parameters.get('scenario', 'Serviço indisponível'), parameters.get('severity', 'medium'), services)
    return format_response(event, runbook)


def extract_parameters(event):
    props = event.get('requestBody', {}).get('content', {}).get(
        'application/json', {}).get('properties', [])
    params = {p['name']: p['value'] for p in props}
    for p in event.get('parameters', []) or []:
        params.setdefault(p['name'], p['value'])
    return params


def format_response(event, result, status=200):
    return {
        'messageVersion': '1.0',
        'response': {
            'actionGroup': event.get('actionGroup', ''),
            'apiPath': event.get('apiPath', ''),
            'httpMethod': event.get('httpMethod', 'POST'),
            'httpStatusCode': status,
            'responseBody': {
                'application/json': {
                    'body': json.dumps(result, ensure_ascii=False)
                }
            }
        }
    }
