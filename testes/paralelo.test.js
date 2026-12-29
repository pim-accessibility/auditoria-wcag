'use strict';
// Páginas em paralelo, lotes, junção, progresso e relatórios ao mesmo tempo. Motores falsos, sem browser.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { spawnSync } = require('child_process');
const A = require('../bin/auditar');
const C = require('../src/consolidar');
const { limitador } = require('../src/paralelo');
const P = require('../src/interface/publico/progresso');
const { numeroDeLotes } = require('../scripts/github/pedido');
const { executar } = require('../scripts/github/executar');
const versiones = require('../src/versiones');
const RAIZ = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paralelo-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const copia = (x) => JSON.parse(JSON.stringify(x)), esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const pags = (n) => Array.from({ length: n }, (_, i) => ({ nombre: `Página ${i + 1}`, url: `https://x.pt/${i}`, mostrar: `https://x.pt/${i}`, indice: i }));
const res = (i, h, regla, sc, html) => ({ pagina: i, herramienta: h, regla: `${h}:${regla}`, codigoRegla: regla, nombreRegla: regla, version: 'v', act: null, criteriosPropios: [sc], veredicto: 'fallo', mensaje: 'm', elemento: { selector: null, html, xpath: `/html[1]/${regla}[1]` } });
const ex = (i, h, regla, sc) => ({ pagina: i, herramienta: h, regla: `${h}:${regla}`, act: null, criteriosPropios: [sc], resultado: 'passed', n: {} });
const REDE = (i) => Object.assign(new Error('403'), { codigo: 'http', detalhe: 403 + i });
// Motores falsos: a página i demora atraso(i). A navegação e a ajuda mudam numa página, para as comparações entre páginas
function motores({ atraso = () => 0, bloqueada = () => false, semQw = () => false, semNav = () => false, limite = (f) => f() } = {}) {
  const m = { ativos: 0, max: 0 };
  const passo = (i, fn) => limite(async () => { m.max = Math.max(m.max, ++m.ativos); try { await esperar(atraso(i)); return fn(); } finally { m.ativos--; } });
  m.qw = { evaluar: (p) => passo(p.indice, () => { if (semQw(p.indice)) throw new Error('qw caiu'); const i = p.indice; return { resultados: [res(i, 'qualweb', 'QW-ACT-R1', '2.4.2', `<title>${i % 2}`)], correctos: [], ejecucion: [ex(i, 'qualweb', 'QW-ACT-R2', '3.1.1')] }; }) };
  m.nav = {
    verificar: (p) => passo(p.indice, () => { if (bloqueada(p.indice)) throw REDE(0); p.carga = { segredo: 1 }; return { urlFinal: p.url }; }),
    analizar: async (p, qw) => { const r = await passo(p.indice, () => { if (semNav(p.indice)) throw new Error('nav caiu'); const i = p.indice; return { resultados: [res(i, 'axe', 'image-alt', '1.1.1', '<img>')], correctos: [], ejecucion: [ex(i, 'axe', 'html-has-lang', '3.1.1')], xpaths: {}, medidas: {}, avisos: [], ayuda: i === 2 ? ['pie: Ajuda'] : ['cabecera: Ajuda'], navegacion: i === 1 ? [{ h: '/b', n: 'B' }, { h: '/a', n: 'A' }] : [{ h: '/a', n: 'A' }, { h: '/b', n: 'B' }], capturas: [{ id: 'base', buffer: Buffer.from(`foto ${i}`) }] }; }); await qw; return r; }
  };
  return m;
}
const nova = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const correr = async (paginas, o, n, extra = {}) => { const linhas = [], eventos = [], m = motores(o); const porPagina = await A.analisarPaginas({ paginas, qw: m.qw, nav: m.nav, n, escrever: (l) => linhas.push(l), avisar: (e) => eventos.push(copia(e)), ...extra, saida: nova(extra.saida || 'x') }); return { porPagina, linhas, eventos, m }; };
const cons = (paginas, porPagina) => C.consolidar({ paginas, porPagina, sensibles: { categorias: [] }, descartes: { descartes: [] }, base: null, nvda: null });

// ---------- páginas em paralelo
test('ordem: os brutos e os resultados são iguais com 1 ou com 4, mesmo com chegadas trocadas', async () => {
  const p1 = pags(6), p4 = pags(6), fecho = [], o = { atraso: (i) => (6 - i) * 8, bloqueada: (i) => i === 4, semQw: (i) => i === 1 };
  const um = await correr(p1, o, 1), quatro = await correr(p4, o, 4, { aoConcluir: (l) => fecho.push(l.map((x) => x.indice)) });
  assert.notDeepStrictEqual(quatro.linhas.map((l) => l[3]), um.linhas.map((l) => l[3]), 'as chegadas têm de vir trocadas');
  for (const l of fecho) assert.deepStrictEqual(l, l.slice().sort((a, b) => a - b));
  assert.deepStrictEqual(quatro.porPagina.map((x) => x.indice), [0, 1, 2, 3, 5]); assert.deepStrictEqual(quatro.porPagina, um.porPagina); assert.deepStrictEqual(p4, p1);
  assert.deepStrictEqual(copia(cons(p4, quatro.porPagina)), copia(cons(p1, um.porPagina)));
});
test('limite: nunca há mais páginas nem mais etapas do que lugares, e nada fica à espera', { timeout: 10000 }, async () => {
  for (const n of [1, 3]) {
    const limite = limitador(n), r = await correr(pags(8), { atraso: () => 4, limite }, n);
    assert.strictEqual(r.m.max, n); assert.strictEqual(r.porPagina.length, 8); assert.ok(Math.max(...r.eventos.map((e) => e.emCurso.length)) <= n);
  }
});
test('página falhada: fica com o motivo e não afeta as outras; uma linha completa por página', async () => {
  const p = pags(4), r = await correr(p, { atraso: (i) => 10 - i, bloqueada: (i) => i === 0, semQw: (i) => i === 2 || i === 3, semNav: (i) => i === 1 || i === 3 }, 4);
  assert.deepStrictEqual(p.map((x) => x.falha && x.falha.codigo), ['http', undefined, undefined, 'analise']);
  assert.strictEqual(r.porPagina[0].nav.falha, 'nav caiu'); assert.strictEqual(r.porPagina[1].qw.falha, 'qw caiu'); assert.strictEqual(p[2].semQualweb, 'qw caiu');
  assert.strictEqual(r.linhas.length, 4); for (let i = 0; i < 4; i++) assert.match(r.linhas.find((l) => l.startsWith(`  [${i + 1}/4] Página ${i + 1} … `)), i === 0 || i === 3 ? /NÃO ANALISADA/ : /resultados \(/);
});

// ---------- progresso
test('progresso: a percentagem nunca recua e as concluídas contam todas as páginas', async () => {
  const { eventos } = await correr(pags(7), { atraso: (i) => (i % 3) * 6, bloqueada: (i) => i === 3 }, 3);
  const seq = [...eventos, { fase: 'consolidar' }, ...[1, 2, 3].map((i) => ({ fase: 'evidencias', i, n: 3 })), { fase: 'informes', idioma: 'pt' }, { fase: 'fin' }];
  const v = seq.map((e) => P.valor(e, 0)); assert.deepStrictEqual(v, v.slice().sort((a, b) => a - b)); assert.strictEqual(v.at(-1), 100);
  assert.strictEqual(P.valor({ fase: 'pagina', i: 1, n: 5, feitas: 0 }, 40), 40); // também não recua com um evento atrasado
  assert.deepStrictEqual([eventos.at(-1).feitas, eventos.at(-1).falhadas], [7, 1]); assert.match(P.texto(eventos.at(-1)), /7 de 7 páginas concluídas, 1 não analisada/);
  const falados = eventos.map((e) => P.anuncio(e)).filter(Boolean); assert.ok(falados.length <= 3 + 7, falados.join('\n')); assert.strictEqual(falados.filter((f) => /Página 4 não analisada: .*403/.test(f)).length, 1);
  assert.match(P.texto({ fase: 'pagina', i: 1, n: 2, nombre: 'Início' }), /página 1 de 2: Início/); assert.strictEqual(P.valor(null, 50), null);
});

// ---------- lotes
const lotear = async (n, total, o = {}, dir = `l${Math.random()}`) => { for (let k = 1; k <= n; k++) { const paginas = pags(total), lote = { k, n }, saida = nova(`${dir}/lote-${k}`), g = (porPagina) => A.gravarLote(saida, { lote, idioma: 'pt', proyecto: 'P', paginas, porPagina }); g([]); await correr(A.doLote(paginas, lote), o, 2, { total, saida: `${dir}/lote-${k}`, aoConcluir: g }); } return path.join(tmp, dir); };
test('divisão: cada página num só lote, com lotes equilibrados; pedidos pequenos não se partem', () => {
  for (const n of [1, 2, 3, 4]) { const l = Array.from({ length: n }, (_, i) => A.doLote(pags(10), { k: i + 1, n }).map((p) => p.indice)); assert.deepStrictEqual(l.flat().sort((a, b) => a - b), pags(10).map((p) => p.indice)); assert.ok(Math.max(...l.map((x) => x.length)) - Math.min(...l.map((x) => x.length)) <= 1); }
  const n = (urls, nvda, extra) => numeroDeLotes({ urls: Array(urls).fill('https://a.pt/'), nvda, ...extra });
  assert.deepStrictEqual([1, 3, 4, 6, 7, 10].map((x) => n(x, false)), [0, 0, 2, 2, 3, 4]); assert.deepStrictEqual([1, 3, 10].map((x) => n(x, true)), [1, 1, 4]); assert.strictEqual(n(0, true, { erro: 'x' }), 0);
});
test('junção: igual a uma execução única, com as comparações entre páginas feitas só no fim', async () => {
  const o = { atraso: (i) => i % 2, bloqueada: (i) => i === 3, semQw: (i) => i === 4 }, p = pags(6), unica = await correr(p, o, 1), j = A.lerLotes(await lotear(3, 6, o));
  for (const x of p) delete x.carga;
  assert.deepStrictEqual(j.porPagina, copia(unica.porPagina)); assert.deepStrictEqual(j.paginas, copia(p));
  const a = cons(p, unica.porPagina), b = cons(j.paginas, j.porPagina); assert.deepStrictEqual(copia(b), copia(a)); assert.deepStrictEqual(copia(j.porPagina), copia(unica.porPagina));
  for (const c of ['ayuda', 'navegacion-coherente']) assert.ok(b.problemas.some((x) => x.clave === c), c);
});
test('lote falhado ou interrompido: as outras páginas mantêm-se e a auditoria fica incompleta', async () => {
  const d = await lotear(3, 6), f = path.join(d, 'lote-2/lote.json'); fs.rmSync(path.join(d, 'lote-1/lote.json')); // o lote 1 (páginas 1 e 4) não deixou nada
  const l = JSON.parse(fs.readFileSync(f)); l.porPagina.pop(); fs.writeFileSync(f, JSON.stringify(l)); // o lote 2 parou antes da página 5
  const j = A.lerLotes(d); assert.deepStrictEqual(j.porPagina.map((x) => x.indice), [1, 2, 5]); assert.deepStrictEqual(j.paginas.filter((p) => p.falha).map((p) => p.indice), [0, 3, 4]);
  const r = cons(j.paginas, j.porPagina); assert.deepStrictEqual(r.resumen.incompleta.paginas, [0, 3, 4]); assert.ok(!r.criterios.some((c) => c.estado === 'sin-errores-auto'));
  fs.writeFileSync(f, '{'); assert.deepStrictEqual(A.lerLotes(d).porPagina.map((x) => x.indice), [2, 5]);
  assert.throws(() => A.lerLotes(path.join(tmp, 'nada')), /Nenhum lote/);
  fs.cpSync(path.join(await lotear(2, 4), 'lote-1'), path.join(d, 'outro'), { recursive: true }); assert.throws(() => A.lerLotes(d), /mesma auditoria/);
});
test('GitHub: a fase final junta os lotes e a ficha tem os mesmos campos; sem lotes, diz porquê', { timeout: 60000 }, async () => {
  const antes = process.env.CHROME_PATH; process.env.CHROME_PATH = '/nao/existe/chrome';
  try {
    const lotes = await lotear(2, 4, { bloqueada: (i) => i === 2 }), pedido = { id: '20270101-1000-a1b2c3', urls: pags(4).map((p) => p.url), projeto: 'P $(x)', idioma: 'pt', leitor: true, nvda: true, lotes: 2 };
    const pub = path.join(tmp, 'pub'), t = path.join(tmp, 'trab'), f = await executar({ pedido, trabalho: t, publicar: pub, lotes });
    assert.strictEqual(f.estado, 'concluida', f.erro); assert.strictEqual(f.resumen.paginas, 3); assert.strictEqual(f.falhadas[0].url, pags(4)[2].url); assert.strictEqual(f.projeto, 'P $(x)');
    assert.deepStrictEqual(f.emFalta, ['pdf']); assert.strictEqual(fs.readFileSync(path.join(pub, 'evidencias/p02-9001.jpg'), 'utf8'), 'foto 1'); assert.match(f.resumen.nvda.erro, /Windows/);
    assert.doesNotMatch(fs.readFileSync(path.join(t, 'resultados.json'), 'utf8'), /segredo/);
    const m = await executar({ pedido, trabalho: path.join(tmp, 'trab2'), publicar: path.join(tmp, 'pub2'), lotes: path.join(tmp, 'nada') }); assert.strictEqual(m.estado, 'erro'); assert.match(m.erro, /Nenhum lote/);
  } finally { if (antes === undefined) delete process.env.CHROME_PATH; else process.env.CHROME_PATH = antes; }
});
test('opções: --paralelo, --lote e --juntar validados', () => {
  for (const v of ['0', '-1', '1.5', 'x', '99', undefined]) assert.throws(() => A.args(['--paralelo', v]), /--paralelo/); assert.strictEqual(A.args(['--paralelo', '3']).paralelo, 3);
  const u = ['--url', 'https://a.pt/']; assert.deepStrictEqual(A.args([...u, '--lote', '2/3']).lote, { k: 2, n: 3 });
  for (const v of ['0/3', '4/3', '1', '1/99', undefined]) assert.throws(() => A.args([...u, '--lote', v]), /--lote/);
  assert.throws(() => A.args(['--pasta', 'x', '--lote', '1/2']), /endereços/); assert.throws(() => A.args([...u, '--juntar', 'x']), /--juntar/); assert.throws(() => A.args(['--juntar']), /--juntar/);
  const h = spawnSync(process.execPath, [path.join(RAIZ, 'bin/auditar.js'), '--ajuda'], { encoding: 'utf8' }).stdout; for (const x of ['--paralelo', '--lote', '--juntar']) assert.ok(h.includes(x), x);
});

// ---------- relatórios
test('PDF e Excel correm ao mesmo tempo, com o browser recebido, e a falha de um não toca no outro', async () => {
  const saida = nova('rel'), p = pags(2), { porPagina } = await correr(p, {}, 2), datos = cons(p, porPagina), browser = {}; let ativos = 0, max = 0, recebido = null;
  const lento = (ext, falha) => ({ generar: async (x) => { if (ext === 'pdf') recebido = x.navegador; max = Math.max(max, ++ativos); await esperar(20); ativos--; if (falha) throw new Error(`${ext} caiu`); fs.writeFileSync(x.ruta || x.rutaPdf, ext); } });
  const g = (pdf, excel, html = { generar: () => 'h' }) => { for (const e of ['html', 'pdf', 'xlsx']) fs.writeFileSync(path.join(saida, `informe-pt.${e}`), 'antigo'); return A.gerarRelatorios({ datos, paginas: p, idioma: 'pt', proyecto: 'P', fecha: 'f', vers: versiones, saida, formatos: ['xlsx', 'pdf', 'html'], configTexto: 'c', navegador: browser, geradores: { html, pdf, excel } }); };
  const ler = () => Object.fromEntries(fs.readdirSync(saida).sort().map((f) => [f.slice(11), fs.readFileSync(path.join(saida, f), 'utf8')]));
  assert.deepStrictEqual(await g(lento('pdf'), lento('xlsx')), []); assert.strictEqual(max, 2); assert.strictEqual(recebido, browser); assert.deepStrictEqual(ler(), { html: 'h', pdf: 'pdf', xlsx: 'xlsx' });
  assert.deepStrictEqual(await g(lento('pdf', true), lento('xlsx')), [{ formato: 'pdf', motivo: 'pdf caiu' }]); assert.deepStrictEqual(ler(), { 'anterior.pdf': 'antigo', html: 'h', xlsx: 'xlsx' });
  fs.rmSync(path.join(saida, 'informe-pt.anterior.pdf'));
  // Relatório e anexos são um só formato: se a geração falhar a meio, não fica um novo ao lado de um antigo
  const an = path.join(saida, 'informe-pt-anexos.pdf'), an0 = path.join(saida, 'informe-pt-anexos.anterior.pdf'); fs.writeFileSync(an, 'antigo');
  assert.strictEqual((await g({ generar: async ({ rutaPdf, rutaAnexos }) => { fs.writeFileSync(rutaPdf, 'novo'); fs.writeFileSync(rutaAnexos, 'novo'); throw new Error('a meio'); } }, lento('xlsx'))).length, 1);
  assert.ok(!fs.existsSync(an) && !fs.existsSync(path.join(saida, 'informe-pt.pdf'))); assert.strictEqual(fs.readFileSync(an0, 'utf8'), 'antigo'); for (const x of [an0, path.join(saida, 'informe-pt.anterior.pdf')]) fs.rmSync(x);
  assert.deepStrictEqual(await g(lento('pdf'), lento('xlsx', true)), [{ formato: 'xlsx', motivo: 'xlsx caiu' }]); assert.deepStrictEqual(ler(), { 'anterior.xlsx': 'antigo', html: 'h', pdf: 'pdf' });
  assert.deepStrictEqual((await g(lento('pdf'), lento('xlsx', true), { generar: () => { throw new Error('h'); } })).map((f) => f.formato), ['html', 'pdf', 'xlsx']);
});

// ---------- distribuição dos testes
test('testes.yml: nenhum ficheiro de testes fica fora dos grupos', () => {
  const grupos = /grupo: \[([^\]]+)\]/.exec(fs.readFileSync(path.join(RAIZ, '.github/workflows/testes.yml'), 'utf8'))[1].split(',').map((s) => s.trim()).filter((g) => g !== 'rapido').map((g) => `testes/${g}.test.js`);
  const rapidos = require('../package.json').scripts['test:rapido'].match(/testes\/\S+/g);
  assert.deepStrictEqual([...grupos, ...rapidos].sort(), fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).map((f) => `testes/${f}`).sort());
});
