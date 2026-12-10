#!/usr/bin/env node
// AI Review da TechNova — análise por regras do diff de um Pull Request.
//
// Uso: node ai-review.js <arquivo.diff> [saida.md]
//   - Lê um diff unificado (git diff base...head).
//   - Analisa SOMENTE as linhas adicionadas (+), com o número da linha no arquivo novo.
//   - Gera o comentário em Markdown (saida.md) e um resumo JSON no stdout.
//   - Código de saída 1 quando há achado CRITICAL (quality gate); 0 caso contrário.
//
// O Bedrock não está disponível no AWS Academy Learner Lab, por isso a "IA" aqui é
// um conjunto de regras. A função analisarLinha() é o ponto em que um modelo de
// linguagem entraria (ver ia-cicd-analise.md).
//
// Para suprimir um falso positivo conscientemente, termine a linha com: ai-review-ignore

const fs = require('fs');

const CRITICAL = 'CRITICAL';
const WARNING = 'WARNING';
const INFO = 'INFO';
const ORDEM = { [CRITICAL]: 0, [WARNING]: 1, [INFO]: 2 };
const ICONE = { [CRITICAL]: '🔴', [WARNING]: '🟡', [INFO]: '🔵' };

// Arquivos analisados (código e configuração). Markdown e imagens ficam de fora.
const ARQUIVO_ANALISADO = /(\.(js|mjs|cjs|ts|json|ya?ml|sh|tf|env)$|(^|\/)Dockerfile[^/]*$)/;
// Fora da análise: lock files (gerados; nomes como "js-tokens" disparariam a regra de
// secret) e o próprio script (as mensagens e regex dele contêm "eval(" e "TODO").
const ARQUIVO_IGNORADO = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|ai-review\.js)$/;
const ehJs = (arquivo) => /\.(js|mjs|cjs|ts)$/.test(arquivo);
const ehDockerfile = (arquivo) => /(^|\/)Dockerfile[^/]*$/.test(arquivo);

const REGRAS = [
  // ---------- CRITICAL: bloqueiam o merge ----------
  {
    id: 'secret-hardcoded',
    severidade: CRITICAL,
    // A palavra-chave pode ter prefixo (dbPassword, JWT_SECRET, githubToken), mas precisa
    // TERMINAR o identificador: http_tokens = "required" e "js-tokens" não são segredos.
    padrao: /\w*(password|passwd|pwd|secret|api[_-]?key|access[_-]?key|token)["']?\s*[:=]\s*["'][^"'\s]{4,}["']/i,
    mensagem: 'Possível secret/credencial hardcoded',
    sugestao: 'Ler de variável de ambiente ou GitHub Secrets (process.env.NOME).',
  },
  {
    id: 'aws-access-key',
    severidade: CRITICAL,
    padrao: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
    mensagem: 'Access key da AWS no código',
    sugestao: 'Revogar a chave e usar credenciais de sessão/role, nunca no repositório.',
  },
  {
    id: 'private-key',
    severidade: CRITICAL,
    padrao: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
    mensagem: 'Chave privada no código',
    sugestao: 'Remover do histórico e guardar em um cofre de segredos.',
  },
  {
    id: 'eval',
    severidade: CRITICAL,
    padrao: /(^|[^\w.])eval\s*\(/,
    soEm: ehJs,
    mensagem: 'Uso de eval(): risco de execução de código arbitrário',
    sugestao: 'Usar JSON.parse ou lógica explícita no lugar de eval().',
  },
  {
    id: 'new-function',
    severidade: CRITICAL,
    padrao: /\bnew\s+Function\s*\(/,
    soEm: ehJs,
    mensagem: 'new Function(): equivalente a eval()',
    sugestao: 'Evitar gerar código em tempo de execução a partir de strings.',
  },
  {
    id: 'sql-injection',
    severidade: CRITICAL,
    padrao: /\b(query|execute|raw)\s*\(\s*(`[^`]*\$\{|["'][^"']*(SELECT|INSERT|UPDATE|DELETE)[^"']*["']\s*\+)/i,
    soEm: ehJs,
    mensagem: 'Possível SQL injection: SQL montado com concatenação/template',
    sugestao: 'Usar query parametrizada: query("... WHERE id = $1", [id]).',
  },
  {
    id: 'command-injection',
    severidade: CRITICAL,
    padrao: /\b(exec|execSync|spawn)\s*\(\s*(`[^`]*\$\{|["'][^"']*["']\s*\+)/,
    soEm: ehJs,
    mensagem: 'Possível command injection: comando de shell com entrada interpolada',
    sugestao: 'Usar execFile/spawn com array de argumentos, sem shell.',
  },
  {
    id: 'tls-desabilitado',
    severidade: CRITICAL,
    padrao: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/,
    mensagem: 'Verificação de certificado TLS desabilitada',
    sugestao: 'Manter a verificação de TLS; configurar a CA correta se necessário.',
  },
  // ---------- WARNING: informam, não bloqueiam ----------
  {
    id: 'console-log',
    severidade: WARNING,
    padrao: /\bconsole\.(log|debug|info)\s*\(/,
    soEm: (arquivo) => ehJs(arquivo) && !/(^|\/)(__tests__|tests?)\//.test(arquivo),
    mensagem: 'console.log em código de produção',
    sugestao: 'Usar um logger estruturado (pino/winston) com nível configurável.',
  },
  {
    id: 'catch-vazio',
    severidade: WARNING,
    padrao: /catch\s*(\(\s*\w*\s*\))?\s*\{\s*\}/,
    soEm: ehJs,
    mensagem: 'catch vazio: o erro é silenciado',
    sugestao: 'Registrar o erro ou propagá-lo; nunca engolir exceções.',
  },
  {
    id: 'bind-todas-interfaces',
    severidade: WARNING,
    padrao: /['"]0\.0\.0\.0['"]|0\.0\.0\.0\/0/,
    mensagem: 'Exposição em 0.0.0.0: conferir se é intencional',
    sugestao: 'Restringir a origem (Security Group/CIDR) ou a interface de escuta.',
  },
  {
    id: 'http-inseguro',
    severidade: WARNING,
    padrao: /["'`]http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0)[^"'`\s]+/,
    mensagem: 'URL http:// (sem TLS) para host externo',
    sugestao: 'Usar https://.',
  },
  {
    id: 'docker-latest',
    severidade: WARNING,
    padrao: /^\s*FROM\s+[^\s:@]+(:latest)?(\s+AS\s+\w+)?\s*$/i,
    soEm: ehDockerfile,
    mensagem: 'Imagem base sem versão fixa (latest implícito)',
    sugestao: 'Fixar a tag (ex.: node:20-alpine) ou o digest.',
  },
  // ---------- INFO: sugestões ----------
  {
    id: 'todo',
    severidade: INFO,
    padrao: /\b(TODO|FIXME|HACK|XXX)\b/,
    mensagem: 'Comentário TODO/FIXME',
    sugestao: 'Resolver ou abrir uma issue antes do merge.',
  },
  {
    id: 'var',
    severidade: INFO,
    padrao: /(^|[;{\s])var\s+\w/,
    soEm: ehJs,
    mensagem: 'Declaração com var',
    sugestao: 'Usar const ou let.',
  },
];

function analisarLinha(arquivo, texto) {
  if (/ai-review-ignore\s*$/.test(texto)) {
    return [];
  }
  return REGRAS
    .filter((r) => (!r.soEm || r.soEm(arquivo)) && r.padrao.test(texto))
    .map((r) => ({ regra: r.id, severidade: r.severidade, mensagem: r.mensagem, sugestao: r.sugestao }));
}

// Percorre o diff unificado acompanhando o arquivo e a linha do lado novo.
function analisarDiff(diff) {
  const achados = [];
  const arquivos = new Set();
  let arquivo = null;
  let linhaNova = 0;

  for (const linha of diff.split('\n')) {
    if (linha.startsWith('diff --git ')) {
      arquivo = null;
    } else if (linha.startsWith('+++ ')) {
      const caminho = linha.slice(4).replace(/^b\//, '');
      arquivo = caminho === '/dev/null' ? null : caminho;
      if (arquivo) {
        arquivos.add(arquivo);
      }
    } else if (linha.startsWith('@@')) {
      const m = /\+(\d+)/.exec(linha);
      linhaNova = m ? Number(m[1]) : 0;
    } else if (arquivo && linha.startsWith('+')) {
      if (ARQUIVO_ANALISADO.test(arquivo) && !ARQUIVO_IGNORADO.test(arquivo)) {
        for (const a of analisarLinha(arquivo, linha.slice(1))) {
          achados.push({ ...a, arquivo, linha: linhaNova, trecho: linha.slice(1).trim().slice(0, 80) });
        }
      }
      linhaNova += 1;
    } else if (arquivo && !linha.startsWith('-') && !linha.startsWith('\\')) {
      linhaNova += 1; // linha de contexto
    }
  }
  achados.sort((a, b) => ORDEM[a.severidade] - ORDEM[b.severidade]
    || a.arquivo.localeCompare(b.arquivo) || a.linha - b.linha);
  return { achados, arquivos: [...arquivos] };
}

const escapar = (s) => s.replace(/\|/g, '\\|').replace(/`/g, "'");

function gerarComentario({ achados, arquivos }) {
  const conta = (sev) => achados.filter((a) => a.severidade === sev).length;
  const criticos = conta(CRITICAL);
  const linhas = [
    '<!-- ai-review-technova -->',
    '## 🤖 AI Code Review — TechNova',
    '',
    criticos > 0
      ? `### ⛔ Quality gate: **BLOQUEADO** — ${criticos} achado(s) CRITICAL`
      : '### ✅ Quality gate: **APROVADO** — nenhum achado CRITICAL',
    '',
    '| Severidade | Quantidade |',
    '|---|---|',
    `| ${ICONE[CRITICAL]} CRITICAL | ${criticos} |`,
    `| ${ICONE[WARNING]} WARNING | ${conta(WARNING)} |`,
    `| ${ICONE[INFO]} INFO | ${conta(INFO)} |`,
    '',
    `Arquivos no diff: ${arquivos.length} · Regras: ${REGRAS.length}`,
  ];
  if (achados.length > 0) {
    linhas.push('', '### Achados', '', '| Sev. | Arquivo:linha | Problema | Sugestão | Trecho |', '|---|---|---|---|---|');
    for (const a of achados.slice(0, 50)) {
      linhas.push(`| ${ICONE[a.severidade]} ${a.severidade} | \`${a.arquivo}:${a.linha}\` | ${a.mensagem} | ${a.sugestao} | \`${escapar(a.trecho)}\` |`);
    }
    if (achados.length > 50) {
      linhas.push('', `_… e mais ${achados.length - 50} achado(s)._`);
    }
  }
  linhas.push('', '---', '_Análise por regras: CRITICAL bloqueia o merge; WARNING e INFO são informativos. Falso positivo consciente: termine a linha com `ai-review-ignore`._');
  return linhas.join('\n');
}

if (require.main === module) {
  const [entrada, saida = 'ai-review.md'] = process.argv.slice(2);
  if (!entrada) {
    console.error('Uso: node ai-review.js <arquivo.diff> [saida.md]');
    process.exit(2);
  }
  const resultado = analisarDiff(fs.readFileSync(entrada, 'utf8'));
  fs.writeFileSync(saida, gerarComentario(resultado));
  const resumo = {
    arquivos: resultado.arquivos.length,
    critical: resultado.achados.filter((a) => a.severidade === CRITICAL).length,
    warning: resultado.achados.filter((a) => a.severidade === WARNING).length,
    info: resultado.achados.filter((a) => a.severidade === INFO).length,
  };
  console.log(JSON.stringify(resumo));
  process.exit(resumo.critical > 0 ? 1 : 0);
}

module.exports = { analisarDiff, analisarLinha, gerarComentario, REGRAS };
