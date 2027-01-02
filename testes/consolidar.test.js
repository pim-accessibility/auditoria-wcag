'use strict';
// Consolidação, identificadores e decisões, com dados sintéticos e sem browser.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { spawnSync } = require('child_process');
const ExcelJS = require('exceljs');
const C = require('../src/consolidar');
const V = require('../site/validacao-nucleo');
const html = require('../src/informe/html'); const excel = require('../src/informe/excel');
const versiones = require('../src/versiones');
const SENS = require('../config/reglas-sensibles.json');
const TESTES = require('../site/testes.json');
const CLI = path.join(__dirname, '../bin/auditar.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'consolidar-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const copia = (x) => JSON.parse(JSON.stringify(x));
const res = (pagina, herramienta, regla, criterios, el = {}, extra = {}) => ({ pagina, herramienta, regla: `${herramienta}:${regla}`, codigoRegla: regla, nombreRegla: regla, version: 'v', act: null, criteriosPropios: criterios, veredicto: 'fallo', mensaje: 'm', elemento: { selector: null, html: `<i id="${regla}">`, xpath: `/html[1]/${regla}[1]`, ...el }, ...extra });
const ex = (pagina, herramienta, regla, criterios, resultado = 'passed', act = null) => ({ pagina, herramienta, regla: `${herramienta}:${regla}`, act, criteriosPropios: criterios, resultado, n: {} });
// Página sem erros: 3.1.1 aprovado pelos dois motores e 1.2.2 sem conteúdo
const pp = (i, { qw = [], nav = [], medidas = {}, avisos = [], cq = [], cn = [] } = {}) => ({ indice: i,
  qw: { resultados: qw, correctos: cq, ejecucion: [ex(i, 'qualweb', 'QW-ACT-R2', ['3.1.1']), ex(i, 'qualweb', 'QW-X', ['1.2.2'], 'inapplicable')] },
  nav: { resultados: nav, correctos: cn, ejecucion: [ex(i, 'axe', 'html-has-lang', ['3.1.1'])], xpaths: {}, medidas, ayuda: [], avisos } });
const pags = (n) => Array.from({ length: n }, (_, i) => ({ nombre: `Página ${i + 1}`, url: `https://x.pt/${i}`, mostrar: `https://x.pt/${i}`, indice: i }));
const cons = (porPagina, o = {}) => C.consolidar({ paginas: o.paginas || pags(porPagina.length), porPagina: copia(porPagina), sensibles: o.sensibles || { categorias: [] }, descartes: { descartes: o.descartes || [] }, base: null, nvda: null });
const crit = (d, id) => d.criterios.find((c) => c.id === id);
const sair = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, CHROME_PATH: '/nao/existe/chrome' } });

// ---------- falhas dos motores
test('sem falhas: estados normais e resumo sem aviso', () => {
  const d = cons([pp(0), pp(1)]);
  assert.strictEqual(crit(d, '3.1.1').estado, 'sin-errores-auto'); assert.strictEqual(crit(d, '1.2.2').estado, 'sin-contenido');
  assert.strictEqual(d.resumen.incompleta, null); assert.deepStrictEqual(d.avisosPagina, []);
});
test('falha do QualWeb numa de duas páginas: nenhum critério parece limpo', () => {
  const b = pp(1); b.qw = { resultados: [], ejecucion: [], correctos: [], falha: 'tempo esgotado' };
  const d = cons([pp(0), b]);
  for (const id of ['3.1.1', '1.2.2']) { assert.strictEqual(crit(d, id).estado, 'revision-pendiente', id); assert.deepStrictEqual(crit(d, id).faltan, { qualweb: [1], navegador: [], parcial: [], paginas: [] }); }
  assert.strictEqual(d.resumen.criterios['sin-errores-auto'] + d.resumen.criterios['sin-contenido'], 0);
  assert.deepStrictEqual(d.resumen.incompleta, { qualweb: [1], navegador: [], avisos: 0, paginas: [] });
  // brutos.json antigo: sem o campo falha, só com as listas vazias
  delete b.qw.falha; const p = pags(2); p[1].semQualweb = 'motivo antigo';
  const a = cons([pp(0), b], { paginas: p }); assert.deepStrictEqual(a.resumen.incompleta.qualweb, [1]); assert.strictEqual(a.avisosPagina[0].qualweb, 'motivo antigo');
});
test('falha do navegador: conserva o QualWeb e o critério fica pendente', () => {
  const a = pp(0, { qw: [res(0, 'qualweb', 'QW-ACT-R1', ['2.4.2'], { xpath: undefined, selector: 'title' })] }); a.nav = C.navVazio('browser fechou');
  const d = cons([a]);
  assert.strictEqual(crit(d, '2.4.2').estado, 'con-errores'); assert.strictEqual(crit(d, '3.1.1').estado, 'revision-pendiente');
  assert.deepStrictEqual(d.resumen.incompleta, { qualweb: [], navegador: [0], avisos: 0, paginas: [] });
});
test('avisos do navegador contam para a auditoria incompleta', () => {
  assert.deepStrictEqual(cons([pp(0, { avisos: ['iframe não analisado', 'arrastre: x'] })]).resumen.incompleta, { qualweb: [], navegador: [], avisos: 2, paginas: [] });
});
test('motores: se só um falhar, a página conserva o outro; se falharem ambos, não foi analisada', async () => {
  const { analisarPagina } = require('../bin/auditar');
  const ok = { ...pp(0).qw, resultados: [1] }, bom = { evaluar: async () => ok }, mau = { evaluar: async () => ({ ...C.qwVazio('qw') }) }, rebenta = { analizar: async () => { throw new Error('crash\nlinha 2'); } };
  let r = await analisarPagina({}, bom, rebenta); assert.strictEqual(r.rq.resultados.length, 1); assert.strictEqual(r.rn.falha, 'crash');
  const p = {}; r = await analisarPagina(p, mau, { analizar: async () => pp(0).nav }); assert.ok(!r.rn.falha); assert.strictEqual(p.semQualweb, 'qw');
  r = await analisarPagina({}, { evaluar: async () => { throw new Error('caiu'); } }, { analizar: async () => pp(0).nav }); assert.strictEqual(r.rq.falha, 'caiu');
  await assert.rejects(analisarPagina({}, mau, rebenta), /crash/);
});

// ---------- decisões por resultado
test('desacordo entre motores, com o XPath já resolvido pelo QualWeb', () => {
  const nav = [res(0, 'axe', 'html-has-lang', ['3.1.1'], { xpath: '/html[1]' }, { act: 'b5c3f8' })];
  const cq = (xp) => [{ pagina: 0, act: 'b5c3f8', elemento: { selector: 'html', xpath: xp } }];
  assert.strictEqual(cons([pp(0, { nav, cq: cq('/html[1]') })]).registro[0].decision.motivo, 'desacuerdo');
  // null definido prevalece sobre o mapa de seletores
  const b = pp(0, { nav, cq: cq(null) }); b.nav.xpaths = { html: '/html[1]' }; assert.strictEqual(cons([b]).registro[0].decision.estado, 'confirmado');
  const c = pp(0, { nav, cq: [{ pagina: 0, act: 'b5c3f8', elemento: { selector: 'html' } }] }); c.nav.xpaths = { html: '/html[1]' }; assert.strictEqual(cons([c]).registro[0].decision.motivo, 'desacuerdo');
});
test('descarte configurado: fica registado como descartado', () => {
  const d = cons([pp(0, { nav: [res(0, 'axe', 'x', ['1.3.1'])] })], { descartes: [{ regla: 'axe:x', condicion: 'siempre', justificacion: { es: 'j', pt: 'j' } }] });
  assert.strictEqual(d.patrones[0].estado, 'descartado'); assert.strictEqual(crit(d, '1.3.1').descartados, 1); assert.strictEqual(crit(d, '1.3.1').confirmados, 0);
});
test('medida inconclusiva: não sugere nem contradiz, e o texto di-lo', () => {
  const x = '/html[1]/p[1]', nav = [res(0, 'axe', 'color-contrast', ['1.4.3'], { xpath: x })];
  const com = (m, sensibles) => cons([pp(0, { nav, medidas: { [x]: m } })], { sensibles });
  const boa = { p90: 9, mediana: 9, minimo: 4.5, sobreImagen: false };
  assert.strictEqual(com(boa).registro[0].decision.motivo, 'medicion-contradice');
  const inc = com({ ...boa, inconclusa: true, p90: null, mediana: null }).registro[0].decision; assert.deepStrictEqual(inc, { estado: 'validar', motivo: 'medicion-inconclusa' });
  assert.strictEqual(com(null).registro[0].decision.estado, 'confirmado'); assert.strictEqual(com({ ...boa, p90: 2 }).registro[0].decision.estado, 'confirmado'); // sem medida, ou medida abaixo do mínimo
  const s = com({ ...boa, sobreImagen: true, inconclusa: true }, SENS).registro[0].decision; assert.strictEqual(s.estado, 'validar'); assert.strictEqual(s.sugerencia, undefined);
  const T = require('../src/informe/textos'); for (const i of ['es', 'pt']) assert.ok(T[i].motivos[inc.motivo]); assert.match(T.pt.medidaTexto({ inconclusa: true }), /inconclusiva/); assert.match(T.es.medidaTexto({ inconclusa: true }), /no concluyente/);
  assert.doesNotMatch(T.pt.medidaTexto({ inconclusa: true }), /undefined|:1/);
});

// ---------- identificadores estáveis. Caso reproduzido: sem a categoria do contraste, G003 passa de 2.4.4 para 3.1.1
// Contraste entre a mediana e o percentil 90 e ligações iguais: continuam por validar, mesmo com a decisão por prova
const caso = () => { const img = { sobreImagen: true, p90: 2, mediana: 9, minimo: 4.5 }; const c = (n) => res(0, 'axe', 'color-contrast', ['1.4.3'], { xpath: `/html[1]/p[${n}]`, html: `<p>${n}</p>` });
  return pp(0, { nav: [c(1), c(2), res(0, 'axe', 'identical-links-same-purpose', ['2.4.4']), res(0, 'axe', 'html-has-lang', ['3.1.1'])], medidas: { '/html[1]/p[1]': img, '/html[1]/p[2]': { ...img, sobreImagen: false } } }); };
const SEM = { categorias: SENS.categorias.filter((c) => c.id !== 'contraste-sobre-imagen') };
const validacao = (d, extra = {}) => ({ proyecto: 'x', idioma: 'pt', paginas: [], criterios: d.criterios, patrones: d.patrones.filter((g) => g.estado !== 'descartado').map((g) => ({ id: g.id, uid: g.uid, huella: g.huella, estado: g.estado, criterios: g.criterios, nombre: { es: 'n', pt: 'n' }, veces: 1 })), ...extra });
const de = (d, sc) => d.patrones.find((g) => g.criterios[0] === sc);
const tudoPassa = (e) => { for (const t of TESTES) e.testes[t.id] = { r: 'passa', erros: [], nota: '' }; return e; };
const final = (dados, e, id) => V.criteriosFinais(dados, TESTES, e, 'pt').find((c) => c.id === id).final;

test('renumeração: a decisão segue o seu problema e nunca passa para outro', () => {
  const a = cons([caso()], { sensibles: SENS }), b = cons([caso()], { sensibles: SEM });
  assert.strictEqual(de(a, '2.4.4').id, 'G003'); assert.strictEqual(de(b, '3.1.1').id, 'G003');
  assert.strictEqual(de(a, '2.4.4').uid, de(b, '2.4.4').uid); assert.strictEqual(de(a, '2.4.4').huella, de(b, '2.4.4').huella);
  assert.match(de(a, '2.4.4').uid, /^P[0-9a-f]{12}$/); assert.strictEqual(new Set(a.patrones.map((g) => g.uid)).size, a.patrones.length);
  const e = tudoPassa(V.vazio('a')), da = validacao(a), db = validacao(b);
  V.decidir(e, da.patrones.find((g) => g.id === 'G003'), 'd', 'nao');
  assert.strictEqual(final(da, e, '2.4.4'), 'sin-errores'); assert.strictEqual(final(db, e, '2.4.4'), 'sin-errores');
  assert.strictEqual(final(db, e, '3.1.1'), 'falla'); // o G003 novo é outro problema: a decisão não o afeta
});
test('uid: não depende da ordem e resolve colisões', () => {
  const p = caso(), q = caso(); q.nav.resultados.reverse();
  const m = (d) => Object.fromEntries(d.patrones.map((g) => [g.clave, [g.uid, g.huella]])); assert.deepStrictEqual(m(cons([p], { sensibles: SENS })), m(cons([q], { sensibles: SENS })));
  const claves = Array.from({ length: 40 }, (_, i) => `c${i}`), u = C.uids(claves, 1); assert.strictEqual(new Set(u).size, 40);
  const inv = C.uids(claves.slice().reverse(), 1).reverse(); assert.deepStrictEqual(inv, u);
});
test('ocorrências diferentes: a decisão fica a reconfirmar, com a antiga para consulta', () => {
  const d1 = cons([pp(0, { nav: [res(0, 'axe', 'link-name', ['2.4.4'])] })], { sensibles: SENS });
  const d2 = cons([pp(0, { nav: [res(0, 'axe', 'link-name', ['2.4.4']), res(0, 'axe', 'link-name', ['2.4.4'], { xpath: '/html[1]/a[2]', html: '<a href="2">' })] })], { sensibles: SENS });
  const v1 = validacao(d1), v2 = validacao(d2), g2 = v2.patrones[0], e = tudoPassa(V.vazio('a'));
  V.decidir(e, v1.patrones[0], 'd', 'nao'); V.decidir(e, v1.patrones[0], 'nota', 'vista por mim');
  assert.strictEqual(v1.patrones[0].uid, g2.uid); assert.notStrictEqual(v1.patrones[0].huella, g2.huella);
  assert.strictEqual(final(v1, e, '2.4.4'), 'sin-errores'); assert.strictEqual(final(v2, e, '2.4.4'), 'pendiente'); assert.strictEqual(V.contar(v2, TESTES, e).reconfirmar, 1);
  const h = V.seccaoHtml(v2, TESTES, e, 'pt'); assert.match(h, /A reconfirmar/); assert.match(h, /antes: Não é erro/); assert.match(h, /vista por mim/); assert.doesNotMatch(h, /undefined/);
  // uma nota não reconfirma; uma decisão nova sim, e a antiga continua consultável, também depois de gravar e abrir
  V.decidir(e, g2, 'nota', 'nova'); assert.strictEqual(final(v2, e, '2.4.4'), 'pendiente');
  const f = V.limpar(copia(e), 'a'); assert.deepStrictEqual(f, e); assert.strictEqual(V.decisaoDe(f, g2).anterior.nota, 'vista por mim');
  V.decidir(f, g2, 'd', 'nao'); assert.strictEqual(final(v2, f, '2.4.4'), 'sin-errores'); assert.strictEqual(V.decisaoDe(f, g2).anterior.d, 'nao'); assert.strictEqual(V.decisaoDe(f, g2).nota, 'nova');
});
test('padrão que deixou de existir: o critério volta a pendente até retirar a decisão', () => {
  const v1 = validacao(cons([caso()], { sensibles: SENS })), v2 = validacao(cons([pp(0)])), e = tudoPassa(V.vazio('a'));
  V.decidir(e, v1.patrones.find((g) => g.criterios[0] === '2.4.4'), 'd', 'erro');
  assert.strictEqual(final(v2, e, '2.4.4'), 'pendiente'); const [o] = V.orfas(v2, e); assert.deepStrictEqual([o.rotulo, o.d], ['G003', 'erro']);
  delete e.decisoes[o.chave]; assert.strictEqual(final(v2, e, '2.4.4'), 'sin-errores');
});
test('erro confirmado com decisão desatualizada: pendente, não aceite em silêncio', () => {
  const v = validacao(cons([pp(0, { nav: [res(0, 'axe', 'html-has-lang', ['3.1.1'])] })])), e = tudoPassa(V.vazio('a')), g = v.patrones[0];
  V.decidir(e, { ...g, huella: 'aaaaaaaaaaaaaaaa' }, 'd', 'nao'); assert.strictEqual(final(v, e, '3.1.1'), 'pendiente');
  V.decidir(e, g, 'd', ''); assert.strictEqual(final(v, e, '3.1.1'), 'falla');
});

// ---------- compatibilidade
const antigo = (d) => { const r = copia(d); for (const g of r.patrones) { delete g.uid; delete g.huella; } return r; };
test('cópia antiga (v:1): abre sem perder testes, erros nem notas e migra só o que é exato', () => {
  const v1 = { v: 1, auditoria: 'a', auditor: 'Ana', projeto: '', idioma: 'pt', atualizado: '2026-01-01', testes: { T01: { r: 'falha', nota: 'n'.repeat(8000), erros: [{ id: 'e1', titulo: 't', onde: 'o', passos: 'p', criterios: ['1.4.3'], gravidade: 'alta', img: null }] } }, decisoes: { G002: { d: 'nao', nota: 'contraste' }, G003: { d: 'erro', nota: 'ligação' } } };
  const velho = antigo(cons([caso()], { sensibles: SENS })), b = cons([caso()], { sensibles: SEM });
  const mig = C.migrarIds(velho, b.patrones); assert.strictEqual(mig.G003.uid, de(b, '2.4.4').uid); assert.strictEqual(mig.G002.uid, null);
  const db = validacao(b, { migracao: mig }), e = V.migrar(V.limpar(copia(v1), 'a'), db);
  assert.strictEqual(e.testes.T01.nota.length, 8000); assert.strictEqual(e.testes.T01.erros[0].passos, 'p'); assert.strictEqual(e.auditor, 'Ana');
  assert.strictEqual(V.decisaoDe(e, db.patrones.find((g) => g.uid === mig.G003.uid)).d, 'erro');
  assert.deepStrictEqual(V.orfas(db, e).map((o) => [o.rotulo, o.nota]), [['G002', 'contraste']]);
  assert.strictEqual(V.decisaoDe(e, db.patrones.find((g) => g.id === 'G003')).d, ''); // 3.1.1 não herda a decisão do G003 antigo
  // sem mapa, nada se aplica; numa auditoria antiga sem uid, continua a valer o número
  assert.strictEqual(V.orfas(validacao(b), V.migrar(V.limpar(copia(v1), 'a'), validacao(b))).length, 2);
  const va = validacao(velho), ea = V.migrar(V.limpar(copia(v1), 'a'), va); assert.strictEqual(V.decisaoDe(ea, va.patrones.find((g) => g.id === 'G003')).d, 'erro'); assert.strictEqual(V.orfas(va, ea).length, 0);
});
test('migração: a mesma chave com outras ocorrências não é exata, e o mapa mantém-se nas gerações seguintes', () => {
  const velho = antigo(cons([caso()], { sensibles: SENS })); velho.problemas.find((p) => p.criterios[0] === '2.4.4').ocurrencias[0].html = '<a>outro</a>';
  const novo = cons([caso()], { sensibles: SENS }), m = C.migrarIds(velho, novo.patrones); assert.strictEqual(m.G003.uid, null); assert.ok(m.G001.uid);
  assert.strictEqual(C.migrarIds({ ...novo, migracao: m }, novo.patrones), m); assert.strictEqual(C.migrarIds(novo, novo.patrones), null);
});

// ---------- ocorrências
test('elementos iguais na mesma página: contam todos e agrupam pela ordem entre páginas', () => {
  const imgs = (p, n) => Array.from({ length: n }, (_, k) => res(p, 'axe', 'image-alt', ['1.1.1'], { html: '<img src="x.png">', xpath: `/html[1]/img[${k + 1}]` }));
  assert.deepStrictEqual(cons([pp(0, { nav: imgs(0, 3) })]).patrones[0].ocurrencias.map((o) => o.paginas), [[0], [0], [0]]);
  assert.deepStrictEqual(cons([pp(0, { nav: imgs(0, 3) }), pp(1, { nav: imgs(1, 2) })]).patrones[0].ocurrencias.map((o) => o.paginas), [[0, 1], [0, 1], [0]]);
});

// ---------- gravação em dois separadores
test('gravação: só escreve se a versão gravada for a que este separador leu', () => {
  const a = { auditoria: 'a', atualizado: 't1' };
  assert.deepStrictEqual(V.decidirGravacao(undefined, null, a).registo.revisao, 1); assert.ok(V.decidirGravacao({ ...a, revisao: 1 }, null, a).conflito);
  assert.strictEqual(V.decidirGravacao({ ...a, revisao: 4 }, V.versaoDe({ ...a, revisao: 4 }), a).registo.revisao, 5);
  assert.ok(V.decidirGravacao({ ...a, revisao: 5 }, V.versaoDe({ ...a, revisao: 4 }), a).conflito);
  assert.ok(V.decidirGravacao({ ...a, atualizado: 't2' }, V.versaoDe(a), a).conflito, 'código antigo noutro separador'); assert.ok(V.decidirGravacao(undefined, V.versaoDe(a), a).conflito, 'apagada noutro separador');
});
test('IndexedDB: compara e escreve na mesma transação e só confirma quando ela termina', async () => {
  const bd = new Map(); let modo = 'completa', transacoes = 0;
  const ped = (tx, fn) => { const r = {}; tx.n++; setImmediate(() => { r.result = fn(); r.onsuccess(); setImmediate(() => { if (--tx.n || modo === 'espera') return; if (modo === 'aborta') { tx.error = new Error('quota'); tx.onabort(); } else { tx.puts.forEach((f) => f()); tx.oncomplete(); } }); }); return r; };
  global.indexedDB = { open: () => { const r = { result: { close() {}, transaction: () => { transacoes++; const tx = { n: 0, puts: [], error: null, objectStore: () => ({ get: (k) => ped(tx, () => bd.get(k)), put: (v) => { const c = structuredClone(v); return ped(tx, () => { tx.puts.push(() => bd.set(c.auditoria, c)); }); } }) }; return tx; } } }; setImmediate(() => r.onsuccess()); return r; } };
  try {
    const A = V.vazio('a'), B = V.vazio('a'); A.auditor = 'A'; B.auditor = 'B';
    const r = await V.armazem.gravar(A, null); assert.strictEqual(r.conflito, false); assert.strictEqual(transacoes, 1);
    assert.strictEqual((await V.armazem.gravar(B, null)).conflito, true); assert.strictEqual(bd.get('a').auditor, 'A');
    assert.strictEqual((await V.armazem.gravar(A, r.versao)).conflito, false);
    modo = 'aborta'; await assert.rejects(V.armazem.gravar(A, V.versaoDe(bd.get('a'))), /quota/);
    modo = 'espera'; let fim = false; V.armazem.gravar(A, V.versaoDe(bd.get('a'))).then(() => { fim = true; }); await new Promise((ok) => setTimeout(ok, 1700)); assert.strictEqual(fim, false, 'sem confirmação não está gravado');
  } finally { delete global.indexedDB; }
});
test('checklist: os campos de texto têm limite visível para o browser', () => {
  const js = fs.readFileSync(path.join(__dirname, '../site/validar.js'), 'utf8');
  const campos = [...js.matchAll(/<(textarea|input type="text")(?:\$\{[^}]*\}|[^>$])*>/g)].map((m) => m[0]); assert.strictEqual(campos.length, 5);
  for (const c of campos) assert.match(c, /maxlength="\$\{V\.LIMITE_TEXTO\}"/);
});

// ---------- relatórios
const incompleta = () => { const b = pp(1, { avisos: ['iframe <externo> não analisado'] }); b.qw = { resultados: [], ejecucion: [], correctos: [], falha: 'motor parou' }; return cons([pp(0, { nav: [res(0, 'axe', 'html-has-lang', ['3.1.1'])] }), b]); };
const dadosInf = (d, idioma) => ({ datos: d, paginas: pags(2), idioma, proyecto: 'P', fecha: '2026-01-01', versiones });
test('HTML: aviso no topo, em cada página e nos critérios', () => {
  for (const [i, t, q] of [['pt', 'Auditoria incompleta', 'Sem resultados do QualWeb: motor parou'], ['es', 'Auditoría incompleta', 'Sin resultados del QualWeb: motor parou']]) {
    const h = html.generar({ ...dadosInf(incompleta(), i), config: 'c' }); const topo = h.slice(0, h.indexOf('</header>'));
    assert.ok(topo.includes(q)); assert.ok(topo.includes('iframe &lt;externo&gt; não analisado'));
    assert.ok(topo.includes(t)); assert.match(h, /class="falta"/); assert.doesNotMatch(h, /undefined/);
  }
  const limpo = html.generar({ ...dadosInf(cons([pp(0), pp(1)]), 'pt'), config: 'c' }); assert.doesNotMatch(limpo, /Auditoria incompleta|undefined/);
});
test('Excel: aviso no resumo e estado de trabalho na língua do relatório', async () => {
  for (const [i, t, por, naoPor] of [['pt', /AUDITORIA INCOMPLETA/, 'Por corrigir', 'Por corregir'], ['es', /AUDITORÍA INCOMPLETA/, 'Por corregir', 'Por corrigir']]) {
    const ruta = path.join(tmp, `i-${i}.xlsx`); await excel.generar({ ...dadosInf(incompleta(), i), ruta });
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(ruta); const celdas = (h) => { const l = []; h.eachRow((r) => r.eachCell((c) => l.push(String(c.value)))); return l; };
    const resumo = celdas(wb.worksheets[0]).join('\n'); assert.match(resumo, t); assert.match(resumo, /motor parou/); assert.match(resumo, /iframe <externo>/);
    const todas = wb.worksheets.flatMap(celdas); assert.ok(todas.includes(por)); assert.ok(!todas.includes(naoPor)); assert.ok(!todas.some((x) => /undefined/.test(x)));
    assert.ok(wb.getWorksheet('Problemas por página').getCell('M2').dataValidation.formulae[0].includes(por));
  }
});
test('formatos: um valor desconhecido é um erro', () => {
  const { args } = require('../bin/auditar');
  for (const f of ['docx', 'html,docx', '', undefined]) assert.throws(() => args(['--formatos', f]), /Formato não suportado/);
  assert.deepStrictEqual(args(['--formatos', 'HTML, xlsx']).formatos, ['html', 'xlsx']); assert.throws(() => args(['--idioma', 'fr']), /Idioma/);
});
test('relatórios: a falha de um formato não impede os outros e fica comunicada', async () => {
  const { gerarRelatorios } = require('../bin/auditar'); const mau = { generar: () => { throw new Error('x'); } }; const bom = { generar: async ({ ruta }) => fs.writeFileSync(ruta, 'ok') };
  const saida = path.join(tmp, 'g'); fs.mkdirSync(saida); fs.writeFileSync(path.join(saida, 'informe-pt.pdf'), 'antigo');
  const g = (geradores) => gerarRelatorios({ ...dadosInf(incompleta(), 'pt'), vers: versiones, saida, formatos: ['html', 'pdf', 'xlsx'], configTexto: 'c', geradores });
  assert.deepStrictEqual(await g({ html, pdf: mau, excel: bom }), [{ formato: 'pdf', motivo: 'x' }]);
  assert.deepStrictEqual(fs.readdirSync(saida).sort(), ['informe-pt.anterior.pdf', 'informe-pt.html', 'informe-pt.xlsx']); // o PDF antigo não passa pelo novo, mas não se perde
  assert.strictEqual(fs.readFileSync(path.join(saida, 'informe-pt.anterior.pdf'), 'utf8'), 'antigo');
  assert.deepStrictEqual((await g({ html, pdf: { generar: () => {} }, excel: mau })).map((f) => f.formato), ['xlsx']);
  assert.deepStrictEqual((await g({ html: mau, pdf: bom, excel: bom })).map((f) => f.formato), ['html', 'pdf']);
});
test('--regenerar: aceita dados antigos, conserva o aviso e grava o mapa; o PDF em falta não falha a execução', () => {
  const dir = path.join(tmp, 'r'); fs.mkdirSync(dir); const b = pp(1); b.qw = { resultados: [], ejecucion: [], correctos: [] }; const porPagina = [caso(), b], paginas = pags(2); paginas[1].semQualweb = 'antigo';
  const velho = antigo(cons(porPagina, { sensibles: SENS, paginas })); delete velho.avisosPagina; delete velho.resumen.incompleta;
  fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ base: null, porPagina, nvda: null }));
  fs.writeFileSync(path.join(dir, 'resultados.json'), JSON.stringify({ proyecto: 'P', fecha: 'f', idioma: 'pt', versiones, paginas, ...velho }));
  const ler = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
  for (let i = 0; i < 2; i++) {
    const r = sair(['--regenerar', path.join(dir, 'resultados.json')]); assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stderr, /não foi possível gerar o ficheiro PDF/); assert.match(r.stdout, /auditoria incompleta/);
    assert.deepStrictEqual(ler('resultados.json').resumen.incompleta, { qualweb: [1], navegador: [], avisos: 0, paginas: [] });
    const v = ler('validacao.json'); assert.ok(v.patrones.every((g) => g.uid && g.huella)); assert.strictEqual(v.migracao.G003.uid, v.patrones.find((g) => g.criterios[0] === '2.4.4').uid); assert.ok(v.migracao.G003.nombre.pt);
  }
  const m = sair(['--regenerar', path.join(dir, 'resultados.json'), '--formatos', 'docx']); assert.strictEqual(m.status, 1); assert.match(m.stderr, /docx/);
});
test('--regenerar: as línguas que já têm relatório saem todas com os números novos, com a versão que as gerou e sem apagar a original', () => {
  const dir = path.join(tmp, 'linguas'); fs.mkdirSync(dir); const porPagina = [caso()], paginas = pags(1);
  fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ base: null, porPagina, nvda: null })); fs.writeFileSync(path.join(dir, 'resultados.json'), JSON.stringify({ proyecto: 'P', fecha: '2026-01-01 10:00', idioma: 'es', versiones: { ...versiones, herramienta: '0.9.9' }, paginas, ...cons(porPagina, { paginas }) }));
  for (const f of ['informe-es.html', 'informe-es.xlsx']) fs.writeFileSync(path.join(dir, f), 'antigo');
  const r = sair(['--regenerar', path.join(dir, 'resultados.json'), '--idioma', 'pt', '--formatos', 'html']); assert.strictEqual(r.status, 0, r.stderr); const ver = (n) => fs.readFileSync(path.join(dir, n), 'utf8');
  for (const [l, re] of [['es', /se volvió a generar[^<]*0\.9\.9/], ['pt', /foi gerado de novo[^<]*0\.9\.9/]]) for (const n of [`informe-${l}.html`, `informe-${l}-auditor.html`]) { assert.match(ver(n), re, n); assert.ok(ver(n).includes(versiones.herramienta), n); }
  assert.notStrictEqual(ver('informe-es.xlsx'), 'antigo'); assert.ok(!fs.existsSync(path.join(dir, 'informe-pt.xlsx')), 'só os formatos pedidos ou que já lá estavam');
  const d = JSON.parse(ver('resultados.json')); assert.strictEqual(d.versiones.herramienta, '0.9.9'); assert.strictEqual(d.regeneracion.herramienta, versiones.herramienta); assert.strictEqual(d.fecha, '2026-01-01 10:00'); assert.deepStrictEqual(fs.readdirSync(dir).filter((x) => /\.tmp$|anterior/.test(x)), []);
});
test('comparação entre páginas: só no mesmo anfitrião e na mesma língua; uma lista cortada diz quantos são', () => {
  const nav = (i, lengua, n, ayuda) => { const p = pp(i); p.nav.navegacion = n.map(([h, x]) => ({ h, n: x })); p.nav.ayuda = ayuda; if (lengua !== undefined) p.nav.lengua = lengua; return p; };
  const A = [['https://x.pt/a', 'Início'], ['https://x.pt/b', 'Contactos']], B = [['https://x.pt/b', 'Contacts'], ['https://x.pt/a', 'Home']], regras = (d) => d.problemas.map((p) => p.grupo.split(':')[1]).sort(), TODAS = ['ayuda-coherente', 'identificacion-coherente', 'navegacion-coherente'];
  const duas = (l1, l2, paginas) => cons([nav(0, l1, A, ['tel']), nav(1, l2, B, ['mail'])], { paginas: paginas || pags(2) });
  assert.deepStrictEqual(regras(duas('pt', 'pt-PT')), TODAS); assert.deepStrictEqual(regras(duas('pt', 'en')), []);
  assert.deepStrictEqual(regras(duas(undefined, undefined)), TODAS, 'auditorias antigas'); assert.deepStrictEqual(regras(duas('pt', '')), TODAS, 'língua desconhecida');
  const outro = pags(2); outro[1].url = 'https://outro.pt/1'; assert.deepStrictEqual(regras(duas('pt', 'pt', outro)), []);
  const redir = pags(2); redir[1].redirecionada = 'https://outro.pt/1'; assert.deepStrictEqual(regras(duas('pt', 'pt', redir)), []);
  // Duas línguas, cada uma com as suas páginas: a segunda compara-se entre si
  const q = cons([nav(0, 'pt', A, []), nav(1, 'pt', A, []), nav(2, 'en', B, []), nav(3, 'en', [B[1], B[0]], [])]); assert.deepStrictEqual(regras(q), ['navegacion-coherente']); assert.match(q.problemas[0].ocurrencias[0].fuentes[0].mensaje, /^Página 4: orden distinto al de Página 3\.$/);
  const M = (x) => Array.from({ length: 60 }, (_, k) => [`https://x.pt/${k}`, `${x}${k}`]), m = cons([nav(0, 'pt', M('a'), []), nav(1, 'pt', M('b'), [])]);
  assert.strictEqual(m.problemas[0].ocurrencias.length, 50); assert.deepStrictEqual(m.limitesGenerales, ['identificacion-coherente: só se listam os primeiros 50 de 60 casos']);
  for (const [l, re] of [['pt', /Várias páginas[^<]*(<[^>]+>)*[^<]*só se listam 50 de 60 casos/], ['es', /Varias páginas[^<]*(<[^>]+>)*[^<]*solo se listan 50 de 60 casos/]]) assert.match(html.generar({ ...dadosInf(m, l), paginas: pags(2), config: 'c' }), re);
});
test('avisos e limites: uma falha impede «sem erros» em todos os critérios; um limite só no critério afetado', () => {
  const est = (d, id) => d.criterios.find((c) => c.id === id).estado;
  assert.strictEqual(est(cons([pp(0)]), '3.1.1'), 'sin-errores-auto');
  const f = cons([pp(0, { avisos: ['axe: iframe não analisado (sem resposta): https://exemplo.pt/x'] })]);
  assert.strictEqual(est(f, '3.1.1'), 'revision-pendiente'); assert.deepStrictEqual(f.criterios[0].faltan.parcial, [0]);
  const b = pp(0); b.nav.limites = ['hover: só se experimentaram os primeiros 40 elementos de 90'];
  const l = cons([b]); assert.strictEqual(l.resumen.incompleta, null); assert.strictEqual(l.avisosPagina[0].limites.length, 1); assert.strictEqual(est(l, '3.1.1'), 'sin-errores-auto');
  b.nav.ejecucion[0].n = { truncado: true }; assert.strictEqual(est(cons([b]), '3.1.1'), 'revision-pendiente');
});
test('página que nenhum motor analisou: a auditoria é incompleta e nada parece limpo', async () => {
  const p = pags(2); p[1].falha = { codigo: 'http', detalhe: 403 }; const d = cons([pp(0)], { paginas: p });
  assert.deepStrictEqual(d.resumen.incompleta, { paginas: [1], qualweb: [], navegador: [], avisos: 0 });
  for (const id of ['3.1.1', '1.2.2']) assert.strictEqual(crit(d, id).estado, 'revision-pendiente', id); assert.deepStrictEqual(crit(d, '2.5.8').faltan.paginas, [1]);
  for (const [i, rot, falta] of [['pt', 'Páginas não analisadas', 'não foi analisada Página 2'], ['es', 'Páginas no analizadas', 'no se analizó Página 2']]) {
    const h = html.generar({ ...dadosInf(d, i), paginas: p, config: 'c' }); assert.match(h.slice(0, h.indexOf('</header>')), new RegExp(`id="incompleta"[\\s\\S]*${rot}</strong>: Página 2`)); assert.ok(h.includes(falta)); assert.doesNotMatch(h, /undefined/);
    const ruta = path.join(tmp, `f-${i}.xlsx`); await excel.generar({ ...dadosInf(d, i), paginas: p, ruta }); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(ruta);
    assert.ok(String(wb.worksheets[0].getCell('B2').value).includes(`${rot}: Página 2`)); let n = 0; wb.worksheets.find((w) => /55/.test(w.name)).eachRow((r) => r.eachCell((c) => { if (String(c.value).includes(falta)) n++; })); assert.ok(n);
  }
});
test('brutos antigos: indícios e conteúdo com exceção não voltam a sair confirmados', () => {
  const rf = (html, xpath) => res(0, 'playwright', 'reflow-320', ['1.4.10'], { html, xpath }, { perdida: true }); const est = (...l) => cons([pp(0, { nav: l })], { sensibles: SENS }).registro.map((r) => r.decision.estado);
  assert.deepStrictEqual(est(res(0, 'playwright', 'trampa-teclado', ['2.1.2']), res(0, 'playwright', 'pegar-bloqueado', ['3.3.8'])), ['validar', 'validar']);
  for (const h of ['<table style="width:900px">', '<TABLE role="grid">', '<img src="a">', '<video controls="">', '<iframe src="x">', '<canvas>', '<svg viewBox="0">', '<math>']) assert.deepStrictEqual(est(rf(h, '/html[1]/x[1]')), ['validar'], h);
  for (const h of ['<table role="presentation">', '<table class="a" role=none>', '<div class="table"><table>', '<html>', '<imgx>']) assert.deepStrictEqual(est(rf(h, '/html[1]/x[1]')), ['confirmado'], h);
  // as células da tabela excetuada são a mesma causa; o elemento ao lado (table[10]) não
  const t = '/html[1]/body[1]/table[1]'; assert.deepStrictEqual(est(rf('<table>', t), rf('<td>', `${t}/tbody[1]/tr[1]/td[1]`), rf('<div>', '/html[1]/body[1]/table[10]/x[1]')), ['validar', 'validar', 'confirmado']);
});
test('código de saída: 1 se falharem todos os formatos pedidos', () => {
  const dir = path.join(tmp, 'c'); fs.mkdirSync(dir); const porPagina = [pp(0)];
  fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ base: null, porPagina, nvda: null })); fs.writeFileSync(path.join(dir, 'resultados.json'), JSON.stringify({ proyecto: 'P', fecha: 'f', idioma: 'pt', versiones, paginas: pags(1), ...cons(porPagina) }));
  for (const [f, c] of [['pdf', 1], ['html,pdf', 0], ['pdf,xlsx', 0]]) { const r = sair(['--regenerar', path.join(dir, 'resultados.json'), '--formatos', f]); assert.strictEqual(r.status, c, f); assert.match(r.stderr, /ficheiro PDF/); }
});
test('cor definida sem a outra (T31): nunca confirma, mesmo com contraste baixo medido no elemento; o contraste, sim', () => {
  const sensibles = require('../config/reglas-sensibles.json'), xpath = '/html[1]/body[1]/b[1]', el = { xpath, html: '<b>x</b>' }, medidas = { [xpath]: { sobreImagen: false, minimo: 4.5, p90: 3.88, minima: 3.88, mediana: 3.88, zona: 'texto' } };
  const d = cons([pp(0, { nav: [res(0, 'axe', 'color-contrast', ['1.4.3'], el)], qw: [res(0, 'qualweb', 'QW-WCAG-T31', ['1.4.3'], el)], medidas })], { sensibles });
  const est = (r) => d.registro.find((x) => x.regla === r).decision.estado; assert.strictEqual(est('axe:color-contrast'), 'confirmado'); assert.strictEqual(est('qualweb:QW-WCAG-T31'), 'descartado', 'já está no contraste');
  const so = cons([pp(0, { qw: [res(0, 'qualweb', 'QW-WCAG-T31', ['1.4.3'], el)], medidas })], { sensibles }); assert.strictEqual(so.registro[0].decision.estado, 'validar');
});

// ---------- decisão com a prova já recolhida
const umaDecisao = (r, o = {}) => cons([pp(0, { nav: r.herramienta === 'qualweb' ? [] : [r], qw: r.herramienta === 'qualweb' ? [r] : [], ...o })], { sensibles: SENS }).registro.find((x) => x.regla === r.regla).decision;
test('contraste sobre imagem: a medição prova a falha ou o cumprimento; entre os dois, decide uma pessoa', () => {
  const x = '/html[1]/p[1]', r = res(0, 'axe', 'color-contrast', ['1.4.3'], { xpath: x }, { veredicto: 'revisar' }), com = (m) => umaDecisao(r, { medidas: { [x]: { sobreImagen: true, minimo: 4.5, ...m } } });
  assert.deepStrictEqual([com({ p90: 2, minima: 1, mediana: 3, zona: 'texto' }).estado, com({ p90: 4.5, minima: 4.5, mediana: 6, zona: 'texto' }).estado, com({ p90: 2, minima: 1, mediana: 4.5, zona: 'texto' }).estado, com({ inconclusa: true, p90: null, mediana: null }).estado], ['confirmado', 'descartado', 'validar', 'validar']);
});
test('nome ausente: confirma com o axe, não com uma etiqueta oculta nem com desacordo; o QualWeb só acompanha', () => {
  const el = { xpath: '/html[1]/a[1]' }, a = (extra) => res(0, 'axe', 'link-name', ['2.4.4', '4.1.2'], el, { act: 'c487ae', ...extra });
  assert.strictEqual(umaDecisao(a()).estado, 'confirmado'); assert.strictEqual(umaDecisao(a({ veredicto: 'revisar' })).estado, 'validar');
  assert.strictEqual(umaDecisao(a({ mensaje: 'Form element has explicit <label> that is hidden' })).estado, 'validar');
  assert.strictEqual(umaDecisao(a(), { cq: [{ pagina: 0, act: 'c487ae', elemento: { selector: 'a', xpath: el.xpath } }] }).estado, 'validar');
  const q = res(0, 'qualweb', 'QW-ACT-R12', ['2.4.4', '4.1.2'], el); assert.strictEqual(umaDecisao(q).estado, 'validar'); assert.strictEqual(umaDecisao(q, { nav: [a()] }).estado, 'confirmado');
});
test('lembretes: não são problemas, ficam no registo e o critério continua a pedir revisão manual', () => {
  const r = res(0, 'qualweb', 'QW-ACT-R62', ['2.4.7'], {}, { veredicto: 'revisar' }), b = pp(0, { qw: [r] }); b.nav.ejecucion.push(ex(0, 'playwright', 'foco-sin-indicador', ['2.4.7']));
  const d = cons([b], { sensibles: SENS }); assert.strictEqual(d.problemas.length, 0); assert.strictEqual(d.resumen.recordatorios, 1); assert.strictEqual(d.registro[0].decision.estado, 'recordatorio'); assert.strictEqual(crit(d, '2.4.7').estado, 'revision-pendiente');
  // com substituta: só se afasta se a verificação própria correu até ao fim
  const t = res(0, 'qualweb', 'QW-WCAG-T23', ['2.4.1'], {}, { modulo: 'wcag-techniques', tecnica: 'G1' }), p = (n) => { const c = pp(0, { qw: [t] }); if (n) c.nav.ejecucion.push({ ...ex(0, 'playwright', 'saltar-bloques', ['2.4.1']), n }); return cons([c]).registro[0].decision.estado; };
  assert.deepStrictEqual([p(null), p({ truncado: true }), p({})], ['validar', 'validar', 'recordatorio']);
});
test('ligação com texto que a regra não leu: nunca é «sem nome»; sem texto, ou com texto escondido, fica como estava', () => {
  const d = (regla, html, extra = {}) => { const x = umaDecisao(res(0, ...regla, ['2.4.4', '4.1.2'], { html }, extra)); return [x.estado, x.sugerencia]; }, AXE = ['axe', 'link-name'], QW = ['qualweb', 'QW-ACT-R12'], aberto = ['validar', undefined], topo = '<a class="top" href="#top"><span>Volver arriba</span></a>';
  for (const g of [AXE, QW]) {
    // Sem medição não se aponta para nenhum lado; com o elemento à vista, o nome medido decide
    assert.deepStrictEqual(d(g, topo), aberto, g[1]); assert.deepStrictEqual(d(g, topo, { nomeVisivel: 'Volver arriba' }), ['validar', 'probable-falso-positivo'], g[1]);
    if (g === AXE) assert.deepStrictEqual(d(g, topo, { nomeVisivel: '' }), ['confirmado', undefined]);
    for (const h of ['<a href="/x"></a>', '<a href="/x"><img src="a.png"></a>', '<a href="/x"><i class="icon"></i></a>', '<a href="/x"><span aria-hidden="true">Ver</span></a>', '<a href="/x"><span hidden>Ver</span></a>', '<a href="/x"><svg><title></title></svg></a>']) assert.deepStrictEqual(d(g, h), [g === AXE ? 'confirmado' : 'validar', undefined], `${g[1]} ${h}`);
  }
  // O que se leu na página manda mais do que o código guardado
  assert.strictEqual(d(AXE, '<a href="/x"><span>Ver</span></a>', { conTexto: false })[0], 'confirmado'); assert.deepStrictEqual(d(AXE, '<a href="/x"></a>', { conTexto: true }), aberto);
  // A verificação própria prova a falta, e o resultado do QualWeb no mesmo elemento acompanha-a
  const y = cons([pp(0, { qw: [res(0, ...QW, ['2.4.4', '4.1.2'], { html: topo, xpath: '/html[1]/body[1]/a[1]' }, { nomeVisivel: '', act: 'c487ae' })], nav: [res(0, 'playwright', 'enlace-sin-nombre-visible', ['2.4.4', '4.1.2'], { html: topo, xpath: '/html[1]/body[1]/a[1]' }, { act: 'c487ae' })] })]);
  assert.deepStrictEqual(y.patrones.map((g) => [g.estado, g.ocurrencias.length]), [['confirmado', 1]]);
});
test('menu só com rato: confirmado apenas se também se compararam os nomes das ligações', () => {
  const f = (extra) => umaDecisao(res(0, 'playwright', 'menu-raton', ['2.1.1'], { html: '<a class="m">Menu</a>' }, extra)); assert.strictEqual(f({ nomesComparados: true }).estado, 'confirmado'); assert.deepStrictEqual([f({}).estado, f({}).sugerencia], ['validar', 'probable-fallo']);
});
test('NVDA que lê parte do endereço: conta como indício, fica ligado ao elemento e tira o «provável falso alarme»', () => {
  const { entradas } = require('../src/informe/titulos'), alvo = (html) => pp(0, { nav: [res(0, 'axe', 'link-name', ['2.4.4', '4.1.2'], { html, xpath: '/html[1]/body[1]/a[1]' })] });
  const c = (html, frase, nome) => { const p = alvo(html); if (nome) p.nav.resultados[0].nomeVisivel = nome; const nvda = { version: 'x', paginas: [{ url: 'https://x.pt/0', lectura: [], titulos: [], tabulacion: [{ frase }] }] }, d = C.consolidar({ paginas: pags(1), porPagina: [copia(p)], sensibles: SENS, descartes: { descartes: [] }, base: null, nvda }); assert.strictEqual(nvda.paginas[0].tabulacion[0].indicio, undefined, 'os dados de origem não mudam'); const classe = entradas(d.patrones, 'pt')[0].classe; assert.strictEqual(d.resumen.entradas.alarmes, classe === 'alarme' ? 1 : 0, 'o resumo conta o mesmo que o relatório'); return [classe, d.resumen.nvda.indicios]; };
  const topo = '<a href="#top"><span>Volver arriba</span></a>'; assert.deepStrictEqual(c(topo, '0 top, same page, link', 'Volver arriba'), ['validar', 1]); assert.deepStrictEqual(c(topo, 'Volver arriba, same page, link', 'Volver arriba'), ['alarme', 0]);
  assert.deepStrictEqual(c('<a href="https://www.facebook.com/entidade.exemplo"></a>', 'list, with 2 items, entidade, link'), ['confirmado', 1]);
});
test('o mesmo elemento com outra classe noutra página conta uma vez, sem perder o código nem a localização de cada um', () => {
  const x = '/html[1]/body[1]/a[1]', e = (i, html) => pp(i, { nav: [res(i, 'axe', 'link-name', ['2.4.4'], { html, xpath: x })] }), g = cons([e(0, '<a class="m" href="/a"></a>'), e(1, '<a class="m active" href="/a"></a>'), e(2, '<a href="/b"></a>')]).patrones[0];
  assert.deepStrictEqual(g.ocurrencias.map((o) => o.paginas), [[0, 1], [2]]); assert.deepStrictEqual(g.ocurrencias[0].otras, [{ pagina: 1, xpath: x, html: '<a class="m active" href="/a"></a>' }]);
});
test('menu com outro acesso já encontrado: por confirmar, sem indício forte', () => {
  const f = (acceso, probable, mensaje = 'x') => { const d = umaDecisao(res(0, 'playwright', 'menu-raton', ['2.1.1'], { html: '<a class="m">Menu</a>' }, { veredicto: 'revisar', probable, mensaje, acceso })); return [d.estado, d.motivo, d.sugerencia]; };
  for (const a of ['enlaces', 'control']) assert.deepStrictEqual(f(a, false), ['validar', 'otro-acceso-visto', undefined]);
  for (const a of ['nombre', 'sin-probar']) assert.deepStrictEqual([f(a, true)[0], f(a, true)[2]], ['validar', 'probable-fallo']);
  assert.deepStrictEqual(f(undefined, true, 'Un clic muestra 7 textos nuevos, pero el control no recibe el foco. Comprobar si otro control permite lo mismo con el teclado.'), ['validar', 'otro-acceso-posible', undefined], 'auditoria antiga: não se diz que se viu outro acesso');
});
test('validação: uma nota sem decisão não se perde quando os elementos mudam, e «É erro» fica gravado', () => {
  const p = (hs) => cons([pp(0, { nav: hs.map((h, i) => res(0, 'axe', 'link-name', ['2.4.4'], { html: h, xpath: `/html[1]/body[1]/a[${i + 1}]` })) })]), v1 = p(['<a href="/a"></a>']), v2 = p(['<a href="/a"></a>', '<a href="/b"></a>']), e = V.vazio('a'), [g1, g2] = [v1.patrones[0], v2.patrones[0]];
  for (const g of [g1, g2]) g.nombre = { es: 'n', pt: 'n' };
  V.decidir(e, g1, 'nota', 'ver com o cliente'); const x = V.decisaoDe(e, g2); assert.deepStrictEqual([x.d, x.reconfirmar, x.notaAntiga, x.anterior.nota], ['', false, true, 'ver com o cliente']);
  assert.strictEqual(V.contar(v2, TESTES, e).reconfirmar, 1); assert.strictEqual(final(v2, e, '2.4.4'), 'falla', 'uma nota não esconde um problema confirmado');
  let h = V.seccaoHtml(v2, TESTES, e, 'pt'); assert.match(h, /Nota anterior: ver com o cliente/); assert.match(h, /o resultado automático mudou depois da nota/); assert.match(h, /sem decisão do auditor/);
  V.decidir(e, g2, 'nota', 'nova'); h = V.seccaoHtml(v2, TESTES, e, 'pt'); assert.match(h, /nova\nNota anterior: ver com o cliente/); assert.strictEqual(V.contar(v2, TESTES, e).reconfirmar, 0);
  const f = V.vazio('a'); V.decidir(f, g1, 'd', 'erro'); assert.strictEqual(V.decisaoDe(f, g2).reconfirmar, true, 'uma confirmação explícita também se avisa');
});
test('validação: três versões seguidas não perdem nenhuma nota nem decisão', () => {
  const g = (huella) => ({ id: 'G001', uid: 'Pabc123', huella, estado: 'validar', criterios: ['2.4.4'], nombre: { es: 'n', pt: 'n' } }), [a, b, c] = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'].map(g);
  const e = V.vazio('a'); V.decidir(e, a, 'nota', 'A'); V.decidir(e, b, 'nota', 'B'); let x = V.decisaoDe(e, c); assert.deepStrictEqual([x.notaAntiga, x.anterior.nota], [true, 'A\nB']);
  // Nota escrita e apagada na segunda versão: a primeira continua lá
  const f = V.vazio('a'); V.decidir(f, a, 'nota', 'A'); V.decidir(f, b, 'nota', 'B'); V.decidir(f, b, 'nota', ''); x = V.decisaoDe(f, c); assert.strictEqual(x.anterior.nota, 'A');
  // Decisão antiga ainda por reconfirmar quando os elementos mudam outra vez, e depois quando o problema desaparece
  const h = V.vazio('a'); V.decidir(h, a, 'd', 'nao'); V.decidir(h, b, 'nota', 'B'); x = V.decisaoDe(h, c); assert.deepStrictEqual([x.reconfirmar, x.anterior.d, x.anterior.nota], [true, 'nao', 'B']);
  assert.deepStrictEqual(V.orfas({ patrones: [] }, e).map((o) => o.nota), ['A\nB']); assert.deepStrictEqual(V.orfas({ patrones: [] }, h).map((o) => [o.d, o.nota]), [['nao', 'B']]);
  assert.strictEqual(V.decisaoDe(V.limpar(JSON.parse(JSON.stringify(e)), 'a'), c).anterior.nota, 'A\nB', 'a cópia de segurança guarda o histórico');
});
test('NVDA: um endereço cortado com reticências também conta como leitura do endereço', () => {
  const nvda = { version: 'x', paginas: [{ url: 'https://x.pt/0', lectura: [{ frase: 'link, festa-da-primavera-no-jardim-mun...' }, { frase: 'link, outra-coisa-que-nao-existe...' }], titulos: [], tabulacion: [] }] };
  const d = C.consolidar({ paginas: pags(1), porPagina: [copia(pp(0, { nav: [res(0, 'axe', 'link-name', ['2.4.4', '4.1.2'], { html: '<a href="/blog/festa-da-primavera-no-jardim-municipal"></a>', xpath: '/html[1]/body[1]/a[1]' })] }))], sensibles: SENS, descartes: { descartes: [] }, base: null, nvda });
  assert.strictEqual(d.resumen.nvda.indicios, 1);
});
test('texto alternativo de uma imagem não conta para o critério de áudio e vídeo', () => {
  const f = (html) => cons([pp(0, { qw: [res(0, 'qualweb', 'QW-WCAG-T8', ['1.1.1', '1.2.1'], { html })] })]).registro[0].criterios; assert.deepStrictEqual(f('<img src="a.png" alt="foto1">'), ['1.1.1']); assert.deepStrictEqual(f('<audio src="a.mp3">'), ['1.1.1', '1.2.1']);
});
test('reflow sem perda provada: por confirmar; com texto cortado, confirmado', () => {
  const f = (extra, el = { html: '<div>' }) => umaDecisao(res(0, 'playwright', 'reflow-320', ['1.4.10'], el, extra)).estado;
  assert.strictEqual(f({ veredicto: 'revisar', sinPerdida: true }), 'validar'); assert.strictEqual(f({ perdida: true }), 'confirmado');
  assert.strictEqual(f({}), 'validar', 'auditoria antiga que não mediu a perda');
  // Auditorias antigas: só se sabia a largura do documento, sem elemento
  assert.strictEqual(f({}, { html: '<html>', xpath: '/html[1]' }), 'validar'); assert.strictEqual(f({}, { html: '<body>', xpath: '/html[1]/body[1]' }), 'validar');
});
test('texto alternativo: só fica por validar o que parece nome de ficheiro ou enchimento', () => {
  const { alternativaDudosa: f } = require('../src/decisao');
  for (const a of ['logoinstagram', 'IMG_2034', 'foto 3', 'banner', 'portada.jpg']) assert.ok(f(`<img src="/x.png" alt="${a}">`), a);
  for (const a of ['', 'Ayuntamiento de Socuéllamos', 'Icono PDF', 'Instagram', 'Plaza Mayor 2024']) assert.ok(!f(`<img src="/x.png" alt="${a}">`), a);
});
test('texto só para leitores de ecrã cortado a 320 px: descartado; qualquer outro texto, por validar', () => {
  const f = (h) => umaDecisao(res(0, 'playwright', 'reflow-320', ['1.4.10'], { html: h }, { veredicto: 'revisar' })).estado;
  assert.deepStrictEqual([f('<span class="sr-only">Menu</span>'), f('<span class="a visually-hidden b">Menu</span>'), f('<span class="nav">sr-only</span>'), f('<span class="sr-only-x">M</span>')], ['descartado', 'descartado', 'validar', 'validar']);
});
test('decisão: uma medição antiga (caixa toda) ou com píxeis abaixo do mínimo nunca prova nem descarta; um defeito real não vira lembrete', () => {
  const { decidir } = require('../src/decisao'), ctx = { completas: new Set(['0|playwright:saltar-bloques']), desacuerdo: false, contraste: true };
  const c = (medida) => decidir({ regla: 'axe:color-contrast', veredicto: 'revisar', pagina: 0, elemento: { html: '<p>' }, medida: { minimo: 4.5, sobreImagen: true, ...medida } }, ctx);
  assert.strictEqual(c({ p90: 2, mediana: 2 }), null); assert.strictEqual(c({ p90: 9, mediana: 9 }), null); assert.strictEqual(c({ p90: 9, mediana: 9, minima: 4, zona: 'texto' }), null);
  assert.strictEqual(c({ p90: 9, mediana: 9, minima: 5, zona: 'texto' }).estado, 'descartado'); assert.strictEqual(c({ p90: 2, mediana: 2, minima: 1, zona: 'texto' }).estado, 'confirmado');
  const t23 = (codigoResultado) => decidir({ regla: 'qualweb:QW-WCAG-T23', veredicto: 'fallo', codigoResultado, pagina: 0, elemento: {} }, { ...ctx, contraste: false });
  assert.strictEqual(t23('F1'), null, 'a ligação aponta para um destino que não existe'); assert.strictEqual(t23('F5').motivo, 'tecnica-no-usada');
});
