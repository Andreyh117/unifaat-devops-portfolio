"""Teste local das 3 Lambdas (action groups) do DevOps Guardian — sem AWS.

Executar:  cd aula-14/bedrock-agent && python test_local.py
Cada Lambda é carregada do seu diretório e chamada com um evento no formato do Bedrock Agent.
"""
import importlib.util
import json
import pathlib
import sys

BASE = pathlib.Path(__file__).resolve().parent


def load(nome):
    spec = importlib.util.spec_from_file_location(nome, BASE / 'lambdas' / nome / 'handler.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def make_event(action_group, api_path, params):
    return {
        'messageVersion': '1.0',
        'agent': {'name': 'devops-guardian'},
        'actionGroup': action_group,
        'apiPath': api_path,
        'httpMethod': 'POST',
        'requestBody': {
            'content': {
                'application/json': {
                    'properties': [{'name': k, 'type': 'string', 'value': v} for k, v in params.items()]
                }
            }
        }
    }


def body(result):
    assert result['messageVersion'] == '1.0'
    assert result['response']['httpStatusCode'] == 200
    return json.loads(result['response']['responseBody']['application/json']['body'])


FALHAS = []


def check(cond, msg):
    print(f"    {'✓' if cond else '✗'} {msg}")
    if not cond:
        FALHAS.append(msg)


# Fixtures montadas por concatenação para não parecerem segredos reais no repositório
SENHA = 'pass' + 'word = "admin' + '123"'
CHAVE = 'aws_key = "AK' + 'IA' + 'ABCDEFGHIJKLMNOP"'

DIFF_RUIM = f"""diff --git a/app/config.js b/app/config.js
--- a/app/config.js
+++ b/app/config.js
@@ -1,2 +1,4 @@
 const x = 1;
+const db{SENHA[0].upper()}{SENHA[1:]};
+const {CHAVE};
diff --git a/Dockerfile b/Dockerfile
--- /dev/null
+++ b/Dockerfile
@@ -0,0 +1,3 @@
+FROM node:latest
+COPY . .
+CMD ["node", "server.js"]
diff --git a/main.tf b/main.tf
--- a/main.tf
+++ b/main.tf
@@ -10,1 +10,2 @@
 resource "aws_security_group" "x" {{
+  cidr_blocks = ["0.0.0.0/0"]
"""

DIFF_BOM = """diff --git a/Dockerfile b/Dockerfile
--- /dev/null
+++ b/Dockerfile
@@ -0,0 +1,5 @@
+FROM node:20-alpine
+COPY . .
+USER node
+HEALTHCHECK CMD wget -q --spider http://localhost:3000/health || exit 1
+CMD ["node", "server.js"]
"""

print('=== Teste 1: Analyze PR (diff com problemas) ===')
analyze = load('analyze_pr')
b = body(analyze.lambda_handler(make_event('pr-analyzer', '/analyze-pr', {
    'prNumber': '1', 'repoName': 'test/repo', 'diff': DIFF_RUIM, 'prTitle': 'update stuff'}), None))
print(f"  Findings: {len(b['findings'])} | Risco: {b['riskLevel']} | Recomendação: {b['recommendation']}")
for f in b['findings']:
    onde = f"{f['file']}:{f['line']}" if f['file'] else '-'
    print(f"    [{f['severity']}] {onde} — {f['message']}")
msgs = [f['message'] for f in b['findings']]
check(b['riskLevel'] == 'high' and b['recommendation'] == 'request_changes', 'risco high → request_changes')
check(any(f['message'] == 'Possível senha hardcoded' and f['file'] == 'app/config.js' and f['line'] == 2
          for f in b['findings']), 'senha detectada em app/config.js:2 (arquivo e linha corretos)')
check('Access key da AWS no código' in msgs, 'access key AWS detectada')
check('Dockerfile sem USER — rodará como root' in msgs and 'Dockerfile sem HEALTHCHECK' in msgs, 'Dockerfile sem USER e sem HEALTHCHECK')
check('Imagem base sem versão fixa (latest)' in msgs, 'FROM node:latest sinalizado')
check(any(f['file'] == 'main.tf' and f['line'] == 11 for f in b['findings']), 'CIDR 0.0.0.0/0 em main.tf:11')
check(any(f['type'] == 'style' for f in b['findings']), 'título fora de conventional commits')
print()

print('=== Teste 2: Analyze PR (diff limpo) ===')
b = body(analyze.lambda_handler(make_event('pr-analyzer', '/analyze-pr', {
    'diff': DIFF_BOM, 'prTitle': 'feat(api): adiciona healthcheck'}), None))
print(f"  Findings: {len(b['findings'])} | Risco: {b['riskLevel']} | Recomendação: {b['recommendation']}")
check(b['findings'] == [] and b['recommendation'] == 'approve', 'nenhum finding → approve (sem falso positivo)')
print()

print('=== Teste 2b: Analyze PR (CIDR citado em documentação não é finding) ===')
DOC = '''diff --git a/docs/rede.md b/docs/rede.md
--- /dev/null
+++ b/docs/rede.md
@@ -0,0 +1,1 @@
+Nunca use 0.0.0.0/0 na porta 22.
'''
b = body(analyze.lambda_handler(make_event('pr-analyzer', '/analyze-pr', {'diff': DOC, 'prTitle': 'docs: rede'}), None))
check(b['findings'] == [], 'sem falso positivo em .md (achado real no PR #12, corrigido)')
print()

print('=== Teste 3: Detect Drift (plan JSON real com SG alterado no console) ===')
drift = load('detect_drift')
plan = {'resource_drift': [{
    'address': 'aws_security_group.notifications', 'type': 'aws_security_group',
    'change': {'actions': ['update'],
               'before': {'name': 'technova-notifications-sg', 'ingress': {'cidr_blocks': ['10.0.0.0/16']}},
               'after': {'name': 'technova-notifications-sg', 'ingress': {'cidr_blocks': ['0.0.0.0/0']}}}},
    {'address': 'aws_instance.notifications', 'type': 'aws_instance',
     'change': {'actions': ['no-op'], 'before': {}, 'after': {}}}]}
b = body(drift.lambda_handler(make_event('drift-detector', '/detect-drift', {
    'terraformDir': 'aula-13/terraform/notifications', 'environment': 'production',
    'planJson': json.dumps(plan)}), None))
for d in b['driftedResources']:
    print(f"    {d['resourceName']} · {d['attribute']}: esperado {d['expected']} → atual {d['actual']}")
for p in b['remediationSteps']:
    print(f'    - {p}')
check(b['hasDrift'] and not b['simulated'], 'drift detectado a partir do plan (não simulado)')
check(len(b['driftedResources']) == 1 and b['driftedResources'][0]['attribute'] == 'ingress.cidr_blocks', 'só o atributo alterado é reportado (no-op ignorado)')
check(any('0.0.0.0/0' in p for p in b['remediationSteps']), 'remediação específica para SG')

b = body(drift.lambda_handler(make_event('drift-detector', '/detect-drift', {
    'planJson': json.dumps({'resource_drift': []})}), None))
check(not b['hasDrift'], 'plan sem drift → hasDrift=false')
b = body(drift.lambda_handler(make_event('drift-detector', '/detect-drift', {}), None))
check(b['simulated'] and b['hasDrift'], 'sem plan → exemplo marcado como simulated')
print()

print('=== Teste 4: Generate Runbook ===')
runbook = load('generate_runbook')
b = body(runbook.lambda_handler(make_event('runbook-generator', '/generate-runbook', {
    'scenario': 'OOM kill no technova-notifications após deploy', 'severity': 'high',
    'affectedServices': 'technova-notifications, technova-api'}), None))
print(f"  {b['title']} | severidade {b['severity']} | {b['estimatedTime']} | {len(b['steps'])} passos")
for s in b['steps']:
    print(f"    {s['order']}. {s['action']}: {s['command']}")
check(b['affectedServices'] == ['technova-notifications', 'technova-api'], 'serviços separados por vírgula')
check(any('OOM' in s['action'] for s in b['steps']), 'passo específico de OOM')
check(any('Rollback' in s['action'] for s in b['steps']), 'passo de rollback (cenário pós-deploy)')
check([s['order'] for s in b['steps']] == list(range(1, len(b['steps']) + 1)), 'passos numerados em ordem')
check(b['steps'][-1]['command'].endswith(':3001/health'), 'health check na porta do serviço')
print()

if FALHAS:
    print(f'❌ {len(FALHAS)} verificação(ões) falharam')
    sys.exit(1)
print('✅ Testes locais OK!')
