'use strict';
// Relatório do auditor: tudo o que a ferramenta encontrou está lá, as decisões mudam o relatório final e o cliente nunca recebe perguntas
const { test, before, after } = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { chromium } = require('playwright'); const axe = require('axe-core'); const { chromeDisponivel } = require('../src/chrome'); const servidor = require('../src/servidor');
const { generar } = require('../src/informe/auditor'); const { FICHAS } = require('../src/informe/fichas'); const { afirmativa, semDuvida, AFIRMATIVAS } = require('../src/informe/afirmativas'); const { dadosValidacao } = require('../src/informe/validacao');
const { CRITERIOS } = require('../src/mapeo'); const V = require('../site/validacao-nucleo'); const TA = require('../src/informe/textos-auditor');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'auditor-')), X = (s) => `/html[1]/body[1]/${s}`;
const pat = (n, estado, criterios, regla, ocs = [{}], extra = {}) => ({ id: `G00${n}`, uid: `P${n}`, huella: `${n}`.repeat(16), estado, criterios, reglas: [{ regla, nombre: 'Original tool rule name', herramienta: regla.split(':')[0] }], paginas: [...new Set(ocs.flatMap((o) => o.paginas || [0]))], problemas: ['P1'], motivos: ['regla-automatica'], sugerencias: [], grupo: `g${n}`,
  ocurrencias: ocs.map((o, i) => ({ xpath: X(`a[${n}${i + 1}]`), html: `<a href="/x${n}-${i}" class="c${n}-${i}">Ligação ${n}-${i}</a>`, paginas: [0], fuentes: [{ herramienta: 'axe', regla, mensaje: `Mensagem ${n}-${i}` }], ...o })), ...extra });
const dados = (patrones = [], estados = {}, extra = {}) => ({ patrones, problemas: [], registro: [], avisosPagina: [], teclados: [], escalas: [], lecturas: [], nvda: null, ejecucion: [], criterios: CRITERIOS.map((c) => ({ ...c, estado: estados[c.id] || 'revision-pendiente' })), resumen: { incompleta: null }, ...extra });
const pags = (n = 2) => Array.from({ length: n }, (_, i) => ({ nombre: `/pagina-${i + 1}`, url: `https://exemplo.pt/pagina-${i + 1}` }));
const base = () => dados([pat(1, 'confirmado', ['2.4.4', '4.1.2'], 'axe:link-name', [{ paginas: [0, 1] }, { paginas: [1] }, { paginas: [1] }]), pat(2, 'validar', ['1.3.1'], 'playwright:titulo-visual', [{}, {}]), pat(3, 'validar', ['1.4.3'], 'axe:color-contrast', [{}], { sugerencias: ['probable-fallo'] })], { '2.4.4': 'con-errores', '4.1.2': 'con-errores', '1.3.1': 'por-validar', '1.4.3': 'por-validar', '3.3.1': 'no-testado' });
const inf = (datos, idioma = 'pt', paginas = pags(), extra = {}) => { const h = generar({ datos, paginas, idioma, proyecto: 'exemplo.pt', fecha: '2026-12-29 23:09', versiones: { axe: '4' }, saida: tmp, ...extra }); assert.doesNotMatch(h.slice(0, h.indexOf('<script')), /undefined|NaN|\[object/, (/.{60}(undefined|NaN|\[object).{40}/.exec(h.slice(0, h.indexOf('<script'))) || [])[0] || 'texto em falta'); return h; };

let browser, srv, n = 0;
before(async () => { const c = chromeDisponivel(); browser = await chromium.launch({ headless: true, ...(c ? { executablePath: c } : {}) }); });
after(async () => { if (browser) await browser.close(); if (srv) await srv.cerrar(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function abrir(html, { ctx, ficheiro, largura = 1280 } = {}) {
  const f = ficheiro || path.join(tmp, `r${++n}.html`); fs.writeFileSync(f, html); const c = ctx || await browser.newContext({ viewport: { width: largura, height: 900 }, acceptDownloads: true }), p = await c.newPage(), erros = []; p.on('pageerror', (e) => erros.push(e.message));
  await p.goto(`file://${f}`); await p.waitForFunction(() => window.__pronto); p.erros = erros; p.ficheiro = f; return p;
}
const ir = (p, h) => p.evaluate((x) => new Promise((ok) => { if (location.hash === `#${x}`) return ok(); addEventListener('hashchange', () => setTimeout(ok, 0), { once: true }); location.hash = x; }), h);
const decidir = async (p, id, v) => { await ir(p, id); await p.check(`input[name="p-${id}"][value="${v}"]`); };
const final = async (p) => { await ir(p, 'final'); return p.locator('#relatorio').innerText(); };
const guardado = (p) => p.waitForFunction(() => /\d\d:\d\d/.test(document.querySelector('#guardado').textContent));
const descarregar = async (p, botao) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(botao)]); const f = path.join(tmp, `d${++n}`); await d.saveAs(f); return { nome: d.suggestedFilename(), texto: fs.readFileSync(f, 'utf8'), f }; };

test('afirmativas: cada problema que se apresenta como pergunta tem título e frase para o cliente, nas duas línguas', () => {
  for (const [regras, f] of FICHAS) for (const i of ['es', 'pt']) { const k = i === 'es' ? 0 : 1, a = afirmativa(f, i), v = (x) => (Array.isArray(f[x]) && !Array.isArray(f[x][0]) ? f[x][k] : f[x] && f[x][k]);
    const t = v('n') || a.titulo; assert.ok(!f.q || t, `${regras}: sem título afirmativo em ${i}`); if (t) assert.doesNotMatch(t, /[?¿]/, String(regras)); if (a.texto) assert.doesNotMatch(a.texto, /[?¿]|podría|poderia/, String(regras)); }
  // As regras sem ficha também podem ficar «É erro»: o nome delas não pode ser uma instrução nem uma dúvida
  const { TITULOS, tituloDaRegra } = require('../src/informe/titulos'), PW = require('../src/motores/navegador').PW || {}, { PWX } = require('../src/motores/complementares');
  for (const k of [...Object.keys(TITULOS), ...Object.keys(PW), ...Object.keys(PWX)]) for (const i of ['es', 'pt']) { const f = (FICHAS.find(([r]) => String(r).split(' ').includes(k)) || [])[1], g = { reglas: [{ regla: `x:${k}` }], criterios: ['1.1.1'] }, t = (f && f.n && f.n[i === 'es' ? 0 : 1]) || afirmativa(f, i, g).titulo || tituloDaRegra(g, i); assert.doesNotMatch(t, /[?¿]|verificar|comprobar|podem? não|pueden? no|se pode arrastar|se puede arrastrar|requiere|exige um percurso|escuta|escucha/i, `${k}: ${t}`); }
  const regras = new Set(FICHAS.flatMap(([r]) => String(r).split(' '))); for (const [l] of AFIRMATIVAS) for (const r of l.split(' ')) assert.ok(regras.has(r) || TITULOS[r] || PW[r] || PWX[r], `regra desconhecida: ${r}`);
  assert.strictEqual(semDuvida('O foco passa por trás do painel. Falta ver o percurso completo.'), 'O foco passa por trás do painel.');
  const chaves = (o) => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? chaves(v).map((x) => `${k}.${x}`) : [k])); assert.deepStrictEqual(chaves(TA.es), chaves(TA.pt));
});

test('nada se perde: códigos, elementos, localização, código, mensagens e os 55 critérios, também sem JavaScript', async () => {
  for (const i of ['pt', 'es']) { const h = inf(base(), i); assert.match(h, i === 'es' ? /<html lang="es"/ : /<html lang="pt-PT"/);
    for (const p of base().patrones) for (const [k, o] of p.ocurrencias.entries()) { const li = [...h.matchAll(/<li data-n="[\s\S]*?<\/li>/g)].map((m) => m[0]).find((x) => x.includes(`${p.id.slice(-1)}-${k}`) && x.includes(`data-g="${p.id}"`)); assert.ok(li, `${p.id} ${k}`); assert.ok(li.includes(o.xpath) && li.includes(`class=&quot;c${p.id.slice(-1)}-${k}`), li); }
    for (const c of CRITERIOS) assert.ok(h.includes(`id="c-${c.id}"`), c.id); assert.doesNotMatch(h, /Anexo 2/); }
  const c = await browser.newContext({ javaScriptEnabled: false }), p = await c.newPage(), f = path.join(tmp, 'sem.html'); fs.writeFileSync(f, inf(base())); await p.goto(`file://${f}`);
  for (const s of ['#visao', '#G001', '#G002', '#G003', '#c-3\\.3\\.1']) assert.ok(await p.isVisible(s), s); assert.ok(!(await p.isVisible('.dec'))); await c.close();
});

test('percurso: a decisão muda o relatório final, com texto afirmativo, só os elementos que são erro e só os critérios que falham', { timeout: 60000 }, async () => {
  const p = await abrir(inf(base())); let t = await final(p);
  assert.match(t, /rascunho/); assert.match(t, /Sem conclusão/); assert.match(t, /Falta a revisão do auditor/); // o que só a ferramenta confirmou não dá conclusão
  await decidir(p, 'G001', 'erro'); await p.uncheck('#G001 [data-crit="4.1.2"]'); await p.click('#G001 .todos summary'); await p.uncheck('#G001 li[data-n="1"] [data-inc]'); assert.match(await p.innerText('#G001 [data-inc-conta]'), /2 de 3/);
  await decidir(p, 'G002', 'erro'); await p.fill('#n-G002', 'Visto com NVDA'); await decidir(p, 'G003', 'nao'); await p.fill('#n-G003', 'Medido: 5,1:1');
  t = await final(p); assert.match(t, /Foram encontradas falhas nas 2 páginas analisadas. Essas páginas não cumprem/);
  assert.match(t, /G002 · Títulos que não estão marcados como títulos/); assert.match(t, /Visto com NVDA/); assert.match(t, /Medido: 5,1:1/);
  const corpo = await p.locator('#relatorio .rp').allInnerTexts(); assert.strictEqual(corpo.length, 2); assert.doesNotMatch(corpo.join(), /\?/); const g1 = corpo.find((x) => x.includes('G001')); assert.match(g1, /2\.4\.4/); assert.doesNotMatch(g1, /4\.1\.2/); assert.doesNotMatch(g1, /Ligação 1-0/);
  const anexo = await p.locator('#relatorio .vercod').innerHTML(); assert.ok(!anexo.includes('c1-0') && anexo.includes('c1-1') && anexo.includes('c1-2'));
  assert.doesNotMatch(await p.innerText('#relatorio table tr:has-text("4.1.2 "):has(strong)'), /Não cumpre|Com erros/i);
  // Critérios: nota obrigatória, contradição e «não verificado»
  await ir(p, 'c-2.4.4'); await p.check('input[name="c-2.4.4"][value="cumpre"]'); assert.match(await p.innerText('#c-2\\.4\\.4 .deriva'), /Contradição/); await p.click('#c-2\\.4\\.4 [data-a=limpar]');
  await p.check('input[name="c-3.3.1"][value="falha"]'); assert.ok(await p.isVisible('#cn-3\\.3\\.1')); await p.check('input[name="c-1.4.3"][value="falha"]'); assert.match(await p.innerText('#c-1\\.4\\.3 .deriva'), /afastou todos/);
  await p.check('input[name="c-2.1.2"][value="nv"]'); await p.fill('#cn-2\\.1\\.2', 'Sem acesso ao mapa'); await final(p); const falta = await p.innerText('#falta'); assert.match(falta, /nota de 3\.3\.1/); assert.match(falta, /falha de 1\.4\.3/); assert.doesNotMatch(falta, /2\.1\.2/); assert.match(await p.innerText('#relatorio'), /Sem acesso ao mapa/);
  await p.click('#falta a:has-text("3.3.1")'); await p.waitForFunction(() => /^3\.3\.1/.test(document.activeElement.textContent)); // a vista muda depois do clique
  // Problema acrescentado
  await p.click('#c-3\\.3\\.1 [data-a=novo]'); await p.fill('#q-titulo', 'Erro <b>sem</b> texto'); await p.fill('#q-texto', 'O campo só fica vermelho.'); await p.selectOption('#q-pag', '1'); await p.setInputFiles('#q-img', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }); await p.waitForSelector('#q-ver img'); await p.click('#novo button[value=ok]');
  assert.match(await p.innerText('#c-3\\.3\\.1 .meus'), /A001 · Erro <b>sem<\/b> texto/); t = await final(p); assert.match(t, /A001 · Erro <b>sem<\/b> texto/); assert.strictEqual(await p.locator('#relatorio .rp:has-text("A001") img').count(), 1); assert.doesNotMatch(await p.innerText('#falta'), /3\.3\.1/);
  // O ficheiro do cliente é autónomo e sem instruções de trabalho
  const d = await descarregar(p, '[data-a=html]'); assert.match(d.nome, /^rascunho-exemplo\.pt-/); assert.doesNotMatch(d.texto, /<script|<button|<input|<template|erro quando:|Como verificar|href="#/); assert.match(d.texto, /<h1>Relatório de acessibilidade \(rascunho\)<\/h1>/);
  const q = await (await browser.newContext()).newPage(); await q.goto(`file://${d.f}`).catch(() => {}); await q.setContent(d.texto); assert.ok(await q.evaluate(() => [...document.querySelectorAll('main h2')].every((x) => parseFloat(getComputedStyle(x).marginTop) >= 20)), 'títulos colados ao texto'); await q.evaluate(axe.source); assert.deepStrictEqual(await q.evaluate(() => axe.run().then((r) => r.violations.map((x) => x.id))), []); await q.context().close();
  // Recarregar não perde nada
  await guardado(p); await p.waitForTimeout(500); await p.reload(); await p.waitForFunction(() => window.__pronto); assert.match(await final(p), /A001/); await ir(p, 'G001'); assert.ok(!(await p.isChecked('#G001 li[data-n="1"] [data-inc]', { strict: true }))); assert.deepStrictEqual(p.erros, []); await p.context().close();
});

test('uma ficha com vários códigos: só está decidida quando todos o estão, e os critérios não voltam a marcar-se', { timeout: 60000 }, async () => {
  const cor = (n, crits, ocs, extra) => pat(n, 'validar', crits, 'axe:color-contrast', ocs, extra), d = dados([cor(1, ['1.4.3'], [{ xpath: X('p[1]') }]), cor(2, ['1.4.3', '1.4.11'], [{ xpath: X('p[2]') }, { xpath: X('p[3]') }], { sugerencias: ['probable-falso-positivo'] })]), p = await abrir(inf(d));
  assert.strictEqual(await p.locator('.ficha').count(), 1); const grava = (l) => p.evaluate((x) => { const V = window.Validacao, D = JSON.parse(document.getElementById('dados').textContent), e = V.vazio(`rel-${D.dados.chave}`); for (const [id, v] of x) V.decidir(e, D.dados.patrones.find((g) => g.id === id), 'd', v); return V.armazem.gravar(e, null); }, l);
  for (const outro of [null, 'nv']) { await p.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase('auditoria-wcag'); r.onsuccess = r.onerror = r.onblocked = ok; })); await p.reload(); await p.waitForFunction(() => window.__pronto); await grava([['G001', 'erro'], ...(outro ? [['G002', outro]] : [])]); await p.reload(); await p.waitForFunction(() => window.__pronto);
    await ir(p, 'G001'); assert.strictEqual(await p.innerText('#np'), '0 de 1'); assert.match(await p.innerText('[data-mudou]'), /G001, é erro; G002, /); assert.match(await final(p), /Situações por decidir/); }
  await decidir(p, 'G001', 'erro'); await p.uncheck('[data-crit="1.4.11"]'); assert.ok(!(await p.isChecked('[data-crit="1.4.11"]'))); assert.match(await p.innerText('[data-contra]'), /G002/); let t = await final(p); assert.ok(!(await p.locator('#relatorio .rp').innerText()).includes('1.4.11')); assert.match(await p.innerText('#falta'), /porque G001, G002 é erro/);
  // Tirar os elementos de um código tira-o do título e da evidência; ao voltar a pô-lo, nenhum critério se perde sem ninguém o tirar
  await ir(p, 'G001'); await p.check('[data-crit="1.4.11"]'); const doG2 = p.locator('.occ li[data-g=G002] [data-inc]'); await p.click('.todos summary'); for (const li of await doG2.all()) await li.uncheck(); assert.ok(!(await p.isChecked('[data-crit="1.4.11"]'))); await doG2.first().check(); assert.ok(await p.isChecked('[data-crit="1.4.11"]')); await doG2.last().check(); await p.click('.todos summary');
  await ir(p, 'G001'); await p.click('.todos summary'); for (const li of await p.locator('.occ li[data-g=G002] [data-inc]').all()) await li.uncheck(); t = await final(p); assert.match(await p.locator('#relatorio .rp h4').innerText(), /^G001 · /); assert.doesNotMatch(await p.innerText('#falta'), /porque G001/); assert.deepStrictEqual(p.erros, []); await p.context().close();
});

test('«não consegui verificar» impede dar o critério por cumprido e o relatório por pronto', { timeout: 60000 }, async () => {
  const p = await abrir(inf(base())); await decidir(p, 'G001', 'nao'); await p.fill('#n-G001', 'n'); await decidir(p, 'G002', 'nao'); await decidir(p, 'G003', 'nv'); await p.fill('#n-G003', 'Sem o ficheiro de cores');
  await ir(p, 'criterios'); await p.evaluate(() => { for (const x of document.querySelectorAll('.crit input[value=cumpre]')) x.click(); }); assert.match(await p.innerText('#c-1\\.4\\.3 .deriva'), /Não verificado/); await ir(p, 'final'); for (const [k, v] of [['auditor', 'A'], ['data', '2027-01-02'], ['metodo', 'M']]) await p.fill(`#${k}`, v); await p.locator('#metodo').blur();
  assert.match(await p.innerText('#falta'), /contradição em 1\.4\.3/); await p.click('#falta a'); await p.check('input[name="c-1.4.3"][value=nv]'); await p.fill('#cn-1\\.4\\.3', 'Ver G003'); const t = await final(p); assert.match(await p.innerText('#falta'), /pronto/);
  assert.match(t, /1\.4\.3\)\. Uma situação não foi verificada/); assert.match(t.slice(t.indexOf('não foi possível verificar e limites'), t.indexOf('Anexo A')), /G003 .*Sem o ficheiro de cores/); assert.doesNotMatch(t.slice(t.indexOf('Anexo B'), t.indexOf('Anexo C')), /G003|\?/); await p.context().close();
});

test('evidência: acompanha os elementos incluídos; a que o auditor escreveu tem de ser revista se eles mudarem', { timeout: 60000 }, async () => {
  const alvo = (l, a) => ({ fuentes: [{ herramienta: 'axe', regla: 'axe:target-size', mensaje: `Target has insufficient size (${l}px by ${a}px, should be at least 24px by 24px)` }] }), p = await abrir(inf(dados([pat(1, 'validar', ['2.5.8'], 'axe:target-size', [alvo(10, 11), alvo(12, 13), alvo(77, 14)])])));
  await decidir(p, 'G001', 'erro'); await p.click('.todos summary'); await p.uncheck('li[data-n="3"] [data-inc]'); await final(p); let t = await p.locator('#relatorio .rp').innerText(); assert.match(t, /10/); assert.doesNotMatch(t, /77/); assert.doesNotMatch(await p.innerText('#falta'), /evidência/);
  await ir(p, 'G001'); await p.click('.cliente summary'); await p.fill('#ev-G001', 'Dois botões medidos.'); await p.uncheck('li[data-n="2"] [data-inc]'); assert.ok(await p.isVisible('[data-ev-velha]')); await final(p); assert.match(await p.innerText('#falta'), /Rever a evidência/); await ir(p, 'G001'); await p.click('[data-a=evid]'); t = await final(p); assert.match(t, /Dois botões medidos/); assert.doesNotMatch(await p.innerText('#falta'), /evidência/); await p.context().close();
});

test('línguas: o que se exclui em português continua excluído em espanhol', () => {
  const ks = (i) => [...inf(base(), i).matchAll(/data-k="(\w+)" data-ev/g)].map((m) => m[1]); assert.deepStrictEqual(ks('pt'), ks('es')); assert.strictEqual(ks('pt').length, 6); assert.strictEqual(new Set(ks('pt')).size, 6);
});

test('teste guiado com o erro descrito: não pede outra descrição', { timeout: 60000 }, async () => {
  const p = await abrir(inf(base())); await p.evaluate(() => { const V = window.Validacao, D = JSON.parse(document.getElementById('dados').textContent), e = V.vazio(`rel-${D.dados.chave}`), q = D.testes.find((x) => x.criterios.includes('2.1.1')); e.testes[q.id] = { r: 'falha', nota: '', erros: [{ id: 'e1', titulo: 'Menu sem teclado', onde: 'Topo', passos: 'Tab', criterios: ['2.1.1'], gravidade: 'alta' }] }; return V.armazem.gravar(e, null); });
  await p.reload(); await p.waitForFunction(() => window.__pronto); const t = await final(p); assert.match(t, /M001 · Menu sem teclado/); assert.doesNotMatch(t, /sem um problema descrito/); assert.doesNotMatch(await p.innerText('#falta'), /nota de 2\.1\.1/); await p.context().close();
});

test('páginas com falhas: um erro sem página não faz a conclusão contar a menos', { timeout: 60000 }, async () => {
  const p = await abrir(inf(dados([pat(1, 'confirmado', ['4.1.2'], 'axe:button-name', [{ paginas: [0] }])], {}, {}), 'pt', pags(5))); await decidir(p, 'G001', 'erro'); assert.match(await final(p), /falhas em 1 das 5 páginas/); await ir(p, 'c-3.3.1'); await p.check('input[name="c-3.3.1"][value=falha]'); assert.match(await final(p), /pelo menos 1 das 5/); await p.context().close();
});

test('geração: se o relatório do auditor falhar, o automático sai na mesma e o do auditor antigo não passa por atual', async () => {
  const { gerarRelatorios } = require('../bin/auditar'), s = path.join(tmp, 'g'), bom = { generar: () => 'novo' }; fs.mkdirSync(s); fs.writeFileSync(path.join(s, 'informe-pt-auditor.html'), 'antigo');
  const f = await gerarRelatorios({ datos: base(), paginas: pags(), idioma: 'pt', proyecto: 'x', fecha: 'f', vers: {}, saida: s, formatos: ['html'], configTexto: '', geradores: { html: bom, auditor: { generar: () => { throw new Error('avaria'); } } } });
  assert.deepStrictEqual(f.map((x) => x.formato), ['auditor']); assert.deepStrictEqual(fs.readdirSync(s).sort(), ['informe-pt-auditor.anterior.html', 'informe-pt.html']);
});

test('completo: com tudo decidido deixa de ser rascunho e, sem falhas, não declara conformidade', { timeout: 60000 }, async () => {
  const p = await abrir(inf(dados([], {}), 'pt', pags(1))); assert.match(await p.innerText('#visao'), /não encontrou problemas/); assert.match(await p.getAttribute('#comecar', 'href'), /criterios/); await ir(p, 'rever'); assert.ok(await p.isVisible('#rever a[href="#criterios"]'));
  await ir(p, 'criterios'); await p.evaluate(() => { for (const x of document.querySelectorAll('.crit input[value=cumpre]')) x.click(); }); assert.strictEqual(await p.innerText('#nc'), '55 de 55');
  await ir(p, 'final'); for (const [k, v] of [['auditor', 'A. Silva'], ['data', '2027-01-02'], ['metodo', 'Teclado e NVDA']]) await p.fill(`#${k}`, v); await p.locator('#metodo').blur();
  assert.match(await p.innerText('#falta'), /pronto para entregar/); const t = await p.innerText('#relatorio'); assert.match(t, /não encontrou falhas/); assert.match(t, /não é uma declaração de conformidade/i); assert.doesNotMatch(t, /rascunho|Sem conclusão/); assert.match((await descarregar(p, '[data-a=html]')).nome, /^relatorio-/); assert.deepStrictEqual(p.erros, []); await p.context().close();
});

test('cópias: continuam noutro computador, são recusadas noutra auditoria, e dois separadores não se apagam', { timeout: 60000 }, async () => {
  const h = inf(base()), p = await abrir(h); await decidir(p, 'G002', 'erro'); const c = await descarregar(p, '[data-a=copia]'); assert.strictEqual(JSON.parse(c.texto).chave, dadosValidacao({ ...base(), paginas: pags(), proyecto: 'exemplo.pt', fecha: '2026-12-29 23:09', idioma: 'pt' }).chave);
  const q = await abrir(h); await ir(q, 'final'); await q.click('summary:has-text("Continuar uma revisão")'); await q.setInputFiles('#abrir', c.f); await q.waitForFunction(() => /1 decisão/.test(document.querySelector('#msg').textContent)); await ir(q, 'G002'); assert.ok(await q.isChecked('input[name="p-G002"][value=erro]'));
  const o = await abrir(inf(base(), 'pt', pags(), { fecha: '2026-12-30 10:00' })); await ir(o, 'final'); await o.click('summary:has-text("Continuar uma revisão")'); await o.setInputFiles('#abrir', c.f); await o.waitForFunction(() => /outra auditoria/.test(document.querySelector('#msg').textContent)); await ir(o, 'G002'); assert.ok(!(await o.isChecked('input[name="p-G002"][value=erro]')));
  // Dois separadores da mesma auditoria
  await guardado(p); const s = await p.context().newPage(); await s.goto(`file://${p.ficheiro}`); await s.waitForFunction(() => window.__pronto); await decidir(s, 'G003', 'nao'); await guardado(s); await decidir(p, 'G001', 'erro'); await p.waitForSelector('#alerta .alerta'); assert.match(await p.innerText('#alerta'), /outro separador/);
  for (const x of [p, q, o]) { assert.deepStrictEqual(x.erros, []); await x.context().close(); }
});

test('no site da ferramenta, as decisões são as mesmas da página dos testes manuais', { timeout: 60000 }, async () => {
  const site = path.join(tmp, 'site'), id = '20270101-1000-a1b2c3', d = path.join(site, 'relatorios', id); fs.cpSync(path.join(__dirname, '../site'), site, { recursive: true }); fs.mkdirSync(d, { recursive: true });
  const datos = base(); fs.writeFileSync(path.join(d, 'informe-pt-auditor.html'), inf(datos)); fs.writeFileSync(path.join(d, 'validacao.json'), JSON.stringify(dadosValidacao({ ...datos, paginas: pags(), proyecto: 'exemplo.pt', fecha: '2026-12-29 23:09', idioma: 'pt' })));
  srv = await servidor.iniciar(site); const c = await browser.newContext(), p = await c.newPage(); const u = srv.base || srv.url || `http://127.0.0.1:${srv.porta || srv.puerto}`;
  await p.goto(`${u.replace(/\/$/, '')}/relatorios/${id}/informe-pt-auditor.html`); await p.waitForFunction(() => window.__pronto); await decidir(p, 'G002', 'nv'); await p.fill('#n-G002', 'Nota partilhada'); await guardado(p); await p.waitForTimeout(500); await ir(p, 'criterios'); await p.click('#guiados a');
  await p.waitForFunction(() => /Nota partilhada/.test([...document.querySelectorAll('textarea')].map((x) => x.value).join()));
  // A cópia de outra auditoria não traz critérios nem problemas para esta
  const outra = { ...V.vazio('outra'), auditor: 'Z', criterios: { '1.1.1': { d: 'cumpre', nota: '' } }, manuais: [{ id: 'm1', titulo: 'De outra', texto: 'x', criterios: ['1.1.1'], pagina: '1' }] }; await p.setInputFiles('#copia-ficheiro', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(outra)) }); await p.click('#confirmar-sim'); await p.waitForFunction(() => /outra auditoria/.test(document.querySelector('#final-aviso').textContent));
  const g = await p.evaluate((x) => window.Validacao.armazem.ler(x), id); assert.deepStrictEqual([g.criterios, g.manuais, g.auditor], [{}, [], 'Z']); assert.match(g.chave, /^[0-9a-f]{16}$/); await c.close();
});

test('casos limite: páginas falhadas, auditoria incompleta, capturas dentro do ficheiro, filtros, axe e 320 px', { timeout: 90000 }, async () => {
  fs.mkdirSync(path.join(tmp, 'evidencias'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'evidencias/p1-1.jpg'), 'IMG');
  const d = base(); d.resumen.incompleta = { qualweb: [1], navegador: [0], avisos: 2 }; const ps = [...pags(), { nombre: '/partida', url: 'https://exemplo.pt/partida', falha: { codigo: 'http', detalhe: 404 } }], muitos = pat(4, 'validar', ['2.5.8'], 'axe:target-size', Array.from({ length: 300 }, () => ({ paginas: [1] }))); d.patrones.push(muitos);
  for (const largura of [1280, 320]) { const p = await abrir(inf(d, largura === 320 ? 'es' : 'pt', ps), { largura }); assert.ok(await p.isVisible('#incompleta')); assert.match(await p.innerText('#falhadas'), /\/partida/); assert.match(await final(p), /\/partida/);
    for (const v of ['visao', 'G001', 'G004', 'criterios', 'final']) { await ir(p, v); if (/^G/.test(v)) await p.check(`input[name="p-${v}"][value=erro]`); await p.evaluate(axe.source); assert.deepStrictEqual(await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }).then((r) => r.violations.map((x) => x.id))), [], `${v} ${largura}`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${v} ${largura}`); }
    await ir(p, 'visao'); await p.selectOption('#fdec', 'pend'); assert.match(await p.innerText('#conta'), /^2 /); await ir(p, 'G002'); assert.ok(await p.isVisible('#filtrado [data-a=tirar]'), 'o aviso de filtros tem de se ver com a lista fechada'); await p.click('#G002 [data-a=seg]'); assert.match(p.url(), /G003/); await p.click('#G003 [data-a=seg]'); assert.match(p.url(), /G002/); assert.deepStrictEqual(p.erros, []); await p.context().close(); }
});

test('desenho: contadores, grupos da tabela à vista, lista que se abre, decisão ao lado da evidência e detalhe técnico num só sítio', { timeout: 60000 }, async () => {
  const longo = base(); longo.patrones[1].ocurrencias = pat(2, 'validar', ['1.3.1'], 'playwright:titulo-visual', Array.from({ length: 60 }, () => ({}))).ocurrencias; const p = await abrir(inf(longo)); assert.deepStrictEqual(await p.locator('#nav a').allInnerTexts(), ['1. Resumo', '2. Problemas 0 de 3', '3. Critérios WCAG 0 de 55', '4. Fechar revisão']); assert.ok(await p.isVisible('#comecar'));
  // Nada tapa os títulos dos grupos (um cabeçalho fixo tapava o primeiro)
  for (const g of await p.locator('#tab th[scope=rowgroup]').all()) { await g.scrollIntoViewIfNeeded(); assert.ok(await g.evaluate((x) => { const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(r.left + 20, r.top + r.height / 2)); })); }
  await ir(p, 'G001'); assert.ok(!(await p.isVisible('.lista a[data-id=G002]'))); await p.click('.lista summary'); await p.click('.lista a[data-id=G002]'); await p.waitForFunction(() => document.activeElement.id === 'h-G002'); assert.ok(!(await p.isVisible('.lista a[data-id=G002]')));
  const caixa = (s) => p.locator(s).boundingBox(), l = await caixa('#G002 .ler'), d = await caixa('#G002 .dec'); assert.ok(d.x >= l.x + l.width && d.y < l.y + 40, 'a decisão não está ao lado');
  await p.click('#G002 .todos summary'); await p.evaluate(() => scrollTo(0, 1500)); const f = await caixa('#G002 .dec'), n = await caixa('#nav'); assert.ok(await p.evaluate(() => scrollY) >= 1500 && f.y >= n.y + n.height && f.y + f.height <= 900, 'a decisão saiu da vista ou está tapada');
  await p.click('.lista summary'); await p.click('.lista a[data-id=G002]'); assert.ok(!(await p.isVisible('.lista a[data-id=G002]')), 'escolher o problema aberto fecha a lista');
  assert.ok(!(await p.isVisible('#G002 .todos .cod >> nth=0'))); await p.click('#G002 [data-a=cod]'); await p.click('.lista summary'); await p.evaluate(axe.source); assert.deepStrictEqual(await p.evaluate(() => axe.run().then((r) => r.violations.map((v) => v.id))), []); await p.click('.lista summary'); const x = await p.innerText('#G002 .todos'); assert.match(x, /playwright:titulo-visual/); assert.match(x, /O que foi testado/); assert.match(x, /Porque falta confirmar/); assert.match(x, /Mensagem 2-0/);
  await p.setViewportSize({ width: 800, height: 900 }); const e = await caixa('#G002 .dec'), k = await caixa('#G002 .ler'); assert.ok(e.y >= k.y + k.height); assert.deepStrictEqual(p.erros, []); await p.context().close();
  const c = await browser.newContext({ javaScriptEnabled: false }), q = await c.newPage(); await q.goto(`file://${p.ficheiro}`); await q.click('#G002 .todos summary'); assert.ok(await q.isVisible('#G002 .todos .cod >> nth=0'), 'sem JavaScript, o código tem de se ler'); await c.close();
});

test('núcleo: uma cópia estragada não entra, e as decisões antigas continuam a valer', () => {
  const dd = dadosValidacao({ ...base(), paginas: pags(), proyecto: 'x', fecha: 'f', idioma: 'pt' }), e = V.limpar({ v: 1, testes: {}, decisoes: { P1: { d: 'erro', huella: '1'.repeat(16) } }, criterios: { '1.1.1': { d: 'mau', nota: 'n' }, __proto__x: { d: 'falha' } }, manuais: [{ id: '"><b>', titulo: 't', texto: 'x', criterios: ['1.1.1', 'x'], img: 'javascript:1', pagina: '../' }] }, 'a');
  assert.strictEqual(e.criterios['1.1.1'].d, ''); assert.deepStrictEqual(Object.keys(e.criterios), ['1.1.1']); assert.deepStrictEqual([e.manuais[0].id, e.manuais[0].img, e.manuais[0].pagina, e.manuais[0].criterios], ['m0', null, '', ['1.1.1']]);
  const cs = V.criteriosFinais(dd, [], e, 'pt'), de = (id) => cs.find((c) => c.id === id); assert.strictEqual(de('2.4.4').final, 'falla'); assert.deepStrictEqual(de('1.1.1').motivos, ['A001']);
});
