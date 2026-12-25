'use strict';
// Remoção de auditorias. «ler» valida o pedido (issue ou formulário do Actions); «rasto» limpa o que mostra os endereços fora do relatório.
const fs = require('fs');
const { execFileSync } = require('child_process');
const ID = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{6}$/;

function ids(ev) {
  let l;
  if (ev.issue) {
    const m = /```json\s*([\s\S]*?)```/.exec(ev.issue.body || '');
    try { l = JSON.parse(m[1]).remover; } catch (e) { throw new Error('O pedido não tem os dados criados pela página de auditoria.'); }
  } else l = String((ev.inputs || {}).ids || '').split(/[\s,]+/).filter(Boolean);
  if (!Array.isArray(l) || !l.length || l.length > 200) throw new Error('Indique entre 1 e 200 auditorias.');
  for (const i of l) if (typeof i !== 'string' || !ID.test(i)) throw new Error('O pedido tem um identificador inválido.');
  return [...new Set(l)];
}

// Execução (registos e ficheiros) e pedido de cada auditoria removida. Uma falha aqui não desfaz a remoção: fica registada.
function rasto(fichas, repo, gh = (...a) => execFileSync('gh', ['api', ...a], { encoding: 'utf8' })) {
  const falhas = [];
  const tentar = (nome, fn) => { try { fn(); } catch (e) { if (!/404|410/.test(String(e.stderr || e.message))) falhas.push(nome); } };
  for (const f of fichas) {
    const run = (/\/actions\/runs\/(\d+)$/.exec(f.execucao || '') || [])[1];
    if (run) tentar(`execução ${run}`, () => gh('-X', 'DELETE', `repos/${repo}/actions/runs/${run}`));
    if (Number.isInteger(f.issue)) tentar(`pedido #${f.issue}`, () => {
      for (const c of JSON.parse(gh(`repos/${repo}/issues/${f.issue}/comments?per_page=100`))) gh('-X', 'DELETE', `repos/${repo}/issues/comments/${c.id}`);
      gh('-X', 'PATCH', `repos/${repo}/issues/${f.issue}`, '-f', 'title=Auditoria removida', '-f', 'body=Auditoria removida.', '-f', 'state=closed');
    });
  }
  return falhas;
}

function resposta(fichas, falhas, repo) {
  const p = fichas.filter((f) => Number.isInteger(f.issue)).map((f) => f.issue);
  return [`Auditorias removidas: ${fichas.length}. A página pode demorar alguns minutos a atualizar.`,
    p.length ? `Os pedidos ficaram vazios, mas o GitHub guarda o histórico de edições. Para os apagar de vez, abra cada um e use «Delete issue»: ${p.map((n) => `https://github.com/${repo}/issues/${n}`).join(' ')}` : '',
    falhas.length ? `Não foi possível limpar: ${falhas.join(', ')}.` : ''].filter(Boolean).join('\n\n');
}

if (require.main === module) {
  const [modo, a, b] = process.argv.slice(2); const repo = process.env.GITHUB_REPOSITORY;
  if (modo === 'ler') fs.writeFileSync(a, ids(JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))).join('\n') + '\n');
  else { const f = JSON.parse(fs.readFileSync(a, 'utf8')); const falhas = rasto(f, repo); fs.writeFileSync(b, resposta(f, falhas, repo)); console.log(fs.readFileSync(b, 'utf8')); }
}
module.exports = { ids, rasto, resposta };
