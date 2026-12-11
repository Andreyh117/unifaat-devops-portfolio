"""Action group "PR Analyzer": análise automatizada de Pull Requests.

Lê um diff unificado (git diff), analisa só as linhas ADICIONADAS e devolve findings
com arquivo e linha, como pede a instrução do agente ("sempre cite arquivo e linha").
"""
import json
import re

MAX_DIFF = 50_000  # diffs maiores são truncados (limite de contexto do modelo)

SECURITY_PATTERNS = [
    # (regex, mensagem, sugestão)
    (re.compile(r'(?i)\b\w*(password|passwd|senha)\w*\s*[:=]\s*["\'][^"\']{3,}["\']'),
     'Possível senha hardcoded',
     'Use variável de ambiente, GitHub Secret ou AWS Secrets Manager'),
    (re.compile(r'(?i)\b\w*(api_?key|secret|token)\s*[:=]\s*["\'][^"\']{6,}["\']'),
     'Possível secret hardcoded',
     'Use variável de ambiente, GitHub Secret ou AWS Secrets Manager'),
    (re.compile(r'AKIA[0-9A-Z]{16}'),
     'Access key da AWS no código',
     'Revogue a chave na IAM imediatamente e use credenciais temporárias/OIDC'),
    (re.compile(r'-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----'),
     'Chave privada no código',
     'Remova do histórico (git filter-repo) e gere um novo par de chaves'),
    (re.compile(r'0\.0\.0\.0/0'),
     'CIDR aberto — acesso irrestrito',
     'Restrinja ao CIDR necessário (ex.: IP do admin /32 ou SG de origem)'),
]

# Onde um CIDR aberto é configuração de verdade (em .md/.txt é só texto: falso positivo)
CODIGO = re.compile(r'(\.(tf|tfvars|ya?ml|json|js|ts|py|sh|hcl)$|(^|/)Dockerfile[^/]*$)')

CONVENTIONAL = re.compile(
    r'^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w\-./ ]+\))?!?: .+')


def parse_diff(diff):
    """Devolve {arquivo: [(linha_no_arquivo_novo, texto_adicionado), ...]}."""
    arquivos, atual, linha = {}, None, 0
    for raw in diff.splitlines():
        if raw.startswith('+++ '):
            nome = raw[4:].strip()
            atual = nome[2:] if nome.startswith('b/') else nome
            arquivos.setdefault(atual, [])
        elif raw.startswith('@@'):
            m = re.search(r'\+(\d+)', raw)
            linha = int(m.group(1)) if m else 0
        elif atual is None:
            continue
        elif raw.startswith('+'):
            arquivos[atual].append((linha, raw[1:]))
            linha += 1
        elif not raw.startswith('-'):
            linha += 1
    # Texto sem cabeçalho de diff: trata como um "arquivo" único
    if not arquivos and diff.strip():
        arquivos['(diff)'] = [(i, t) for i, t in enumerate(diff.splitlines(), 1)]
    return arquivos


def analyze(diff, pr_title=''):
    truncated = len(diff) > MAX_DIFF
    diff = diff[:MAX_DIFF]
    findings = []

    for arquivo, linhas in parse_diff(diff).items():
        for numero, texto in linhas:
            for regex, msg, sugestao in SECURITY_PATTERNS:
                if regex.search(texto):
                    if msg.startswith('CIDR') and not CODIGO.search(arquivo):
                        continue  # documentação/evidência citando 0.0.0.0/0 não é configuração
                    sev = 'warning' if msg.startswith('CIDR') else 'error'
                    findings.append({'type': 'security', 'severity': sev, 'file': arquivo,
                                     'line': numero, 'message': msg, 'suggestion': sugestao})

        nome = arquivo.rsplit('/', 1)[-1]
        if nome.startswith('Dockerfile'):
            conteudo = '\n'.join(t for _, t in linhas)
            primeira = linhas[0][0] if linhas else 1
            for numero, texto in linhas:
                if re.match(r'\s*FROM\s+\S+:latest\b', texto, re.I) or re.match(r'\s*FROM\s+[^:\s]+\s*$', texto, re.I):
                    findings.append({'type': 'reliability', 'severity': 'warning', 'file': arquivo,
                                     'line': numero, 'message': 'Imagem base sem versão fixa (latest)',
                                     'suggestion': 'Fixe a tag (ex.: node:20-alpine) ou o digest'})
            if re.search(r'^\s*FROM\b', conteudo, re.M | re.I):
                if not re.search(r'^\s*USER\s+(?!root\b)\S+', conteudo, re.M | re.I):
                    findings.append({'type': 'security', 'severity': 'warning', 'file': arquivo,
                                     'line': primeira, 'message': 'Dockerfile sem USER — rodará como root',
                                     'suggestion': 'Adicionar USER non-root'})
                if not re.search(r'^\s*HEALTHCHECK\b', conteudo, re.M | re.I):
                    findings.append({'type': 'improvement', 'severity': 'warning', 'file': arquivo,
                                     'line': primeira, 'message': 'Dockerfile sem HEALTHCHECK',
                                     'suggestion': 'Adicionar HEALTHCHECK instruction'})

    if pr_title and not CONVENTIONAL.match(pr_title):
        findings.append({'type': 'style', 'severity': 'info', 'file': None, 'line': None,
                         'message': f'Título não segue conventional commits: "{pr_title}"',
                         'suggestion': 'Formato: tipo(escopo): descrição'})

    risk_level = ('high' if any(f['severity'] == 'error' for f in findings)
                  else 'medium' if any(f['severity'] == 'warning' for f in findings) else 'low')
    return {
        'summary': f'{len(findings)} finding(s). Risco: {risk_level}' + (' (diff truncado)' if truncated else ''),
        'riskLevel': risk_level,
        'findings': findings,
        'recommendation': 'request_changes' if risk_level == 'high' else 'approve',
        'truncated': truncated,
    }


def to_markdown(result):
    icone = {'error': '🔴', 'warning': '🟡', 'info': '🔵'}
    linhas = [f"**{result['summary']}** — recomendação: `{result['recommendation']}`", '']
    if result['findings']:
        linhas += ['| Sev. | Onde | Problema | Sugestão |', '|---|---|---|---|']
        for f in result['findings']:
            onde = f"`{f['file']}:{f['line']}`" if f.get('file') else '—'
            linhas.append(f"| {icone.get(f['severity'], '')} {f['severity']} | {onde} | {f['message']} | {f['suggestion']} |")
    else:
        linhas.append('Nenhum problema encontrado. ✅')
    return '\n'.join(linhas)


def lambda_handler(event, context):
    """Entrada do Bedrock Agent (action group com schema OpenAPI)."""
    parameters = extract_parameters(event)
    result = analyze(parameters.get('diff', ''), parameters.get('prTitle', ''))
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
