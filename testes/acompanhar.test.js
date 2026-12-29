'use strict';
// Estado e progresso das auditorias na página pública. Sem browser nem rede.
const { test } = require('node:test');
const assert = require('node:assert');
const A = require('../site/acompanhar');
const { doLote } = require('../bin/auditar');
const { numeroDeLotes } = require('../scripts/github/pedido');

const T = '2026-12-29T16:09:32Z';
const run = (x) => ({ id: 1, status: 'in_progress', conclusion: null, created_at: T, run_started_at: T, updated_at: '2026-12-29T16:25:45Z', ...x });
const job = (name, estado, passo) => ({ name, status: ['ok', 'falha', 'saltado'].includes(estado) ? 'completed' : estado, conclusion: { ok: 'success', falha: 'failure', saltado: 'skipped' }[estado] || null, started_at: '2026-12-29T16:10:00Z', completed_at: estado === 'ok' ? '2026-12-29T16:11:00Z' : null, steps: passo ? [{ name: passo, status: 'in_progress' }] : [] });
const ver = (jobs, total = 7, r) => { const x = A.daExecucao(run(r), jobs.map((j) => job(...j)), total); return [x.estado, x.paginas && x.paginas.feitas, x.progresso && x.progresso.percentagem]; };
const P = 'in_progress', Q = 'queued', LOTE = 'Analisar o lote';

test('repartição das páginas: igual à do motor', () => {
  for (let total = 1; total <= 10; total++) { const n = numeroDeLotes({ urls: Array(total).fill('x'), nvda: true }); for (let k = 1; k <= n; k++) assert.strictEqual(A.noLote(total, k, n), doLote(Array(total).fill(0), { k, n }).length); }
});
test('percurso de uma auditoria de 7 páginas com NVDA: nunca recua nem chega a 100 % antes do fim', () => {
  const passos = [
    [[], { status: 'queued' }, 'aguardar', 0],
    [[['pedido', P]], {}, 'iniciar', 0],
    [[['pedido', 'ok'], ['nvda', P], ['analisar (1)', P, 'Run npm ci'], ['analisar (2)', Q], ['analisar (3)', Q]], {}, 'iniciar', 0],
    [[['pedido', 'ok'], ['nvda', P], ['analisar (1)', P, LOTE], ['analisar (2)', Q], ['analisar (3)', Q]], {}, 'analisar', 0],
    [[['pedido', 'ok'], ['nvda', P], ['analisar (1)', 'ok'], ['analisar (2)', P, LOTE], ['analisar (3)', P, LOTE]], {}, 'analisar', 3],
    [[['pedido', 'ok'], ['nvda', P], ['analisar (1)', 'ok'], ['analisar (2)', 'ok'], ['analisar (3)', 'ok']], {}, 'executar', 7],
    [[['pedido', 'ok'], ['nvda', 'ok'], ['analisar (1)', 'ok'], ['analisar (2)', 'ok'], ['analisar (3)', 'ok'], ['relatorio', P]], {}, 'relatorio', 7],
    [[['pedido', 'ok'], ['nvda', 'ok'], ['analisar (1)', 'ok'], ['analisar (2)', 'ok'], ['analisar (3)', 'ok'], ['relatorio', 'ok'], ['guardar', 'ok'], ['pagina / publicar', P]], {}, 'relatorio', 7]];
  let antes = -1;
  for (const [jobs, r, estado, feitas] of passos) { const [e, f, pc] = ver(jobs, 7, r); assert.strictEqual(e, estado, JSON.stringify(jobs)); assert.strictEqual(f, feitas); if (pc !== null) { assert.ok(pc >= antes && pc < 100, `${antes} → ${pc}`); antes = pc; } }
  assert.strictEqual(antes, 91); // 11 de 12 tarefas
});
test('casos especiais: lote falhado, sem lotes, total desconhecido, falha e cancelamento', () => {
  assert.deepStrictEqual(ver([['pedido', 'ok'], ['nvda', 'saltado'], ['analisar (1)', 'falha'], ['analisar (2)', 'ok'], ['relatorio', P]], 4).slice(0, 2), ['relatorio', 2], 'as páginas de um lote falhado não contam como analisadas');
  assert.deepStrictEqual(ver([['pedido', 'ok'], ['nvda', 'saltado'], ['analisar', 'saltado'], ['relatorio', P]], 2), ['executar', 0, 16]);
  assert.deepStrictEqual(ver([['pedido', 'ok'], ['nvda', P], ['analisar (1)', 'ok'], ['analisar (2)', P, LOTE]], null), ['analisar', null, 28]);
  assert.strictEqual(ver([], 7, { status: 'completed', conclusion: 'failure' })[0], 'falhou'); assert.match(A.daExecucao(run({ status: 'completed', conclusion: 'cancelled' }), [], 7).detalhe, /cancelada/);
  assert.strictEqual(ver([], 7, { status: 'completed', conclusion: 'success' })[0], 'relatorio', 'só é concluída com o relatório publicado');
});
test('auditoria publicada: concluída só se nada faltou', () => {
  const f = (x, r) => A.daFicha({ id: '20261229-1609-7f7cf2', criada: '2026-12-29T16:23:48.492Z', estado: 'concluida', urls: ['a', 'b'], falhadas: [], resumen: { paginas: 2, incompleta: null, nvda: { paginas: 2 }, ...r }, ...x });
  const ok = f(); assert.strictEqual(ok.estado, 'concluida'); assert.deepStrictEqual(ok.paginas, { feitas: 2, total: 2 }); assert.strictEqual(ok.inicio, '2026-12-29T16:09:00.000Z');
  assert.strictEqual(f({ inicio: T, terminada: '2026-12-29T16:24:40Z' }).fim, '2026-12-29T16:24:40Z');
  const m = f({ falhadas: [{ url: 'b' }] }, { incompleta: { paginas: [1], qualweb: [], navegador: [], avisos: 0 }, nvda: { paginas: 1 } }); assert.strictEqual(m.estado, 'com-erros'); assert.deepStrictEqual(m.paginas, { feitas: 1, total: 2 }); assert.strictEqual(m.detalhe, '1 página não analisada');
  assert.match(f({}, { nvda: { paginas: 0 } }).detalhe, /o NVDA leu 0 de 2 páginas/); assert.match(f({ emFalta: ['pdf'] }).detalhe, /sem PDF/); assert.strictEqual(f({ estado: 'erro', erro: 'X' }).estado, 'falhou');
});
test('pedido, duração e ritmo das consultas', () => {
  const t = { title: 'a', body: '```json\n{"urls":["https://a.pt/","https://a.pt/"]}\n```', created_at: '2026-12-29T16:09:29Z' };
  assert.strictEqual(A.issueDe(run({ display_title: 'a' }), [{ ...t, created_at: '2026-12-29T12:00:00Z' }, t]), t); assert.deepStrictEqual(A.lerPedido(t.body).urls, ['https://a.pt/']); assert.strictEqual(A.lerPedido('nada'), null);
  assert.deepStrictEqual([5000, 65000, 3700000, NaN].map(A.duracao), ['5 s', '1 min', '1 h 1 min', '—']);
  assert.strictEqual(A.intervalo({ ativas: true, restantes: 60, renova: 3600000, agora: 0 }), 62069); assert.strictEqual(A.intervalo({ ativas: true, restantes: 0, renova: 100000, agora: 0 }), 102000); assert.strictEqual(A.intervalo({ ativas: false, agora: 0 }), 300000);
});
test('PDF: contam como uma tarefa, mostram-se em espera e uma falha não esconde o resto', () => {
  const run = { status: 'in_progress', created_at: '2026-12-29T16:00:00Z' }, j = (name, status, conclusion = null) => ({ name, status, conclusion, steps: [] });
  const x = A.daExecucao(run, [j('pedido', 'completed', 'success'), j('nvda', 'completed', 'skipped'), j('pdf', 'in_progress'), j('analisar (1)', 'completed', 'success'), j('analisar (2)', 'completed', 'success')], 4);
  assert.strictEqual(x.estado, 'executar'); assert.match(x.detalhe, /Falta validar os PDF/); assert.deepStrictEqual([x.progresso.feitas, x.progresso.total], [5, 9]);
  const f = (pdfs) => A.daFicha({ id: '20261229-1609-7f7cf2', criada: '2026-12-29T16:23:48.492Z', estado: 'concluida', urls: ['a'], resumen: { paginas: 1 }, pdfs });
  assert.strictEqual(f({ estado: 'concluida' }).estado, 'concluida'); assert.strictEqual(f({ estado: 'sem-pdf' }).estado, 'concluida'); assert.match(f({ estado: 'erro' }).detalhe, /PDF não foram validados/); assert.match(f({ estado: 'incompleta', porAnalisar: 2 }).detalhe, /2 PDF por analisar/);
});
