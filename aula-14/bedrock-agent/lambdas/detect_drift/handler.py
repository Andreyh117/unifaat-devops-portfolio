"""Action group "Drift Detector": detecção de drift de infraestrutura.

Modo real: recebe `planJson`, a saída de
    terraform plan -refresh-only -out=drift.tfplan && terraform show -json drift.tfplan
e lista os atributos que mudaram fora do Terraform (resource_drift / resource_changes).

Modo demonstração: sem `planJson`, devolve um exemplo didático (marcado com simulated=true),
como no enunciado da aula — a Lambda não roda `terraform` sozinha.
"""
import json

IGNORAR = {'tags_all', 'timeouts'}


def diff_atributos(antes, depois, prefixo=''):
    """Compara dois dicts de atributos e devolve [(caminho, esperado, atual)]."""
    mudancas = []
    antes, depois = antes or {}, depois or {}
    for chave in sorted(set(antes) | set(depois)):
        if chave in IGNORAR:
            continue
        a, d = antes.get(chave), depois.get(chave)
        caminho = f'{prefixo}{chave}'
        if isinstance(a, dict) and isinstance(d, dict):
            mudancas += diff_atributos(a, d, caminho + '.')
        elif a != d:
            mudancas.append((caminho, a, d))
    return mudancas


def detectar(plan):
    """Usa resource_drift (o que mudou fora do Terraform) e, na falta, resource_changes."""
    drifted = []
    entradas = plan.get('resource_drift') or plan.get('resource_changes') or []
    for rc in entradas:
        change = rc.get('change', {})
        acoes = change.get('actions', [])
        if acoes in (['no-op'], ['read']):
            continue
        if 'delete' in acoes and not change.get('after'):
            drifted.append({'resourceType': rc.get('type'), 'resourceName': rc.get('address'),
                            'attribute': '(recurso inteiro)', 'expected': 'existe', 'actual': 'removido fora do Terraform'})
            continue
        for caminho, esperado, atual in diff_atributos(change.get('before'), change.get('after')):
            drifted.append({'resourceType': rc.get('type'), 'resourceName': rc.get('address'),
                            'attribute': caminho,
                            'expected': json.dumps(esperado, ensure_ascii=False),
                            'actual': json.dumps(atual, ensure_ascii=False)})
    return drifted


def remediacao(drifted, environment):
    if not drifted:
        return ['Nenhuma ação necessária.']
    alvos = sorted({d['resourceName'] for d in drifted})
    passos = [
        'Identificar quem alterou e quando (CloudTrail: eventos Modify*/Authorize*/Revoke* nos recursos abaixo)',
        f'Se a mudança manual for indevida: terraform apply ({environment}) para restaurar o estado declarado'
        + ''.join(f' -target={a}' for a in alvos),
        'Se a mudança for legítima: incorporá-la ao código via PR (o plan deve ficar sem mudanças)',
    ]
    if any('cidr' in d['attribute'] or 'ingress' in d['attribute'] for d in drifted):
        passos.append('Regra de SG alterada: revisar exposição e considerar SCP/Config Rule que bloqueie 0.0.0.0/0')
    return passos


EXEMPLO = [{
    'resourceType': 'aws_security_group',
    'resourceName': 'aws_security_group.notifications',
    'attribute': 'ingress.cidr_blocks',
    'expected': '["10.0.0.0/16"]',
    'actual': '["0.0.0.0/0"]'
}]


def lambda_handler(event, context):
    parameters = extract_parameters(event)
    environment = parameters.get('environment', 'staging')
    plan_json = parameters.get('planJson')

    if plan_json:
        plan = json.loads(plan_json) if isinstance(plan_json, str) else plan_json
        drifted, simulated = detectar(plan), False
    else:
        drifted, simulated = EXEMPLO, True

    result = {
        'environment': environment,
        'terraformDir': parameters.get('terraformDir', ''),
        'simulated': simulated,
        'hasDrift': bool(drifted),
        'driftedResources': drifted,
        'remediationSteps': remediacao(drifted, environment),
    }
    return format_response(event, result)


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
