'use strict';
// A própria interface: axe, contraste em repouso, :hover e :focus-visible, e o comportamento no fim de uma auditoria.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const net = require('net');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const axe = require('axe-core');
const { chromeDisponivel } = require('../src/chrome');
const servidor = require('../src/servidor');

const RAIZ = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'interface-'));
const app = path.join(tmp, 'app'), dados = path.join(tmp, 'dados'), site = path.join(tmp, 'site'), pode = path.join(tmp, 'pode-acabar');
const LARGURAS = [1366, 320], VER = '#historico a[href^="?auditoria="]';
const criterios = { 'con-errores': 3, 'por-validar': 10, 'revision-pendiente': 20, 'sin-errores-auto': 20, 'sin-contenido': 2 };
const resumen = { patrones: { confirmado: 2, validar: 3, descartado: 1 }, problemas: { confirmado: 2, validar: 3, descartado: 1 }, resultadosBrutos: 9, paginas: 2, paginasFalhadas: 1, criterios, buenasPracticas: 0, incompleta: { qualweb: [1], navegador: [0], avisos: 2 } };
const RESULTADOS = { idioma: 'es', paginas: [{ nombre: 'Início' }, { nombre: 'Contacto <b>' }], resumen };
const VALIDACAO = { proyecto: 'Exemplo', idioma: 'es', paginas: [{ nombre: 'Início', url: 'https://a.exemplo/' }], criterios: require('../site/criterios.json'), patrones: [['G001', 'confirmado', '1.4.3'], ['G002', 'validar', '2.4.4']].map(([id, estado, c]) => ({ id, estado, criterios: [c], nombre: { es: id, pt: id }, veces: 1 })) };
const RELATORIO = '<!doctype html><html lang="es"><title>r</title><p>r</p></html>';
const HIST = { id: '2027-01-01_1000_exemplo', projeto: 'Exemplo', criada: '2027-01-01T10:00:00Z', idioma: 'es', entrada: { urls: ['https://um-endereco-bastante-comprido.exemplo/com/um/caminho/longo'] }, estado: 'concluida' };

let browser, srv, filho, porta, url;
async function abrirInterface() {
  filho = spawn(process.execPath, [path.join(app, 'bin/interface.js')], { env: { ...process.env, AUDITORIA_DADOS: dados, AUDITORIA_PORTA: String(porta) } });
  await new Promise((ok, no) => { filho.stdout.on('data', (d) => /Interface/.test(d) && ok()); filho.on('exit', () => no(new Error('a interface não arrancou'))); });
}
const fechar = () => new Promise((r) => { if (!filho || filho.exitCode !== null || filho.signalCode) return r(); filho.on('exit', r); filho.kill('SIGKILL'); });
function guardar(m) {
  const d = path.join(dados, m.id); fs.mkdirSync(d, { recursive: true });
  for (const [f, x] of [['auditoria.json', m], ['resultados.json', RESULTADOS], ['validacao.json', VALIDACAO]]) fs.writeFileSync(path.join(d, f), JSON.stringify(x));
  fs.writeFileSync(path.join(d, 'informe-es.html'), RELATORIO); fs.writeFileSync(path.join(d, 'informe-es.pdf'), 'x');
}
before(async () => {
  for (const d of ['src', 'site', 'package.json', 'bin/interface.js']) fs.cpSync(path.join(RAIZ, d), path.join(app, d), { recursive: true });
  fs.symlinkSync(path.join(RAIZ, 'node_modules'), path.join(app, 'node_modules'), 'junction');
  // Auditoria falsa: espera pelo sinal e escreve um resultado incompleto
  fs.writeFileSync(path.join(app, 'bin/auditar.js'), `const fs=require('fs'),p=require('path');const s=process.argv[process.argv.indexOf('--saida')+1];console.log('@@PROGRESO {"fase":"pagina","i":1,"n":2,"nombre":"Início"}');console.log('linha do registo');
    // Com login: o primeiro «já entrei» não serve, o segundo sim
    let espera=process.argv.includes('--login')?2:0;const pr=(o)=>console.log('@@PROGRESO '+JSON.stringify(o));if(espera){console.log('argumentos '+process.argv.slice(2).join(' '));pr({fase:'login'});process.stdin.on('data',()=>{pr({fase:'login-verificar'});setTimeout(()=>{if(--espera)pr({fase:'login',aviso:'A sessão não foi aceite.'});else{pr({fase:'pagina',i:1,n:2,nombre:'Início'});process.stdin.destroy();}},300);});}
    const t=setInterval(()=>{if(espera||!fs.existsSync(${JSON.stringify(pode)}))return;clearInterval(t);fs.writeFileSync(p.join(s,'resultados.json'),${JSON.stringify(JSON.stringify(RESULTADOS))});fs.writeFileSync(p.join(s,'informe-es.html'),${JSON.stringify(RELATORIO)});},50);`);
  guardar(HIST);
  porta = await new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); }); url = `http://127.0.0.1:${porta}/`;
  await abrirInterface();
  // Página pública, com uma auditoria publicada
  fs.cpSync(path.join(RAIZ, 'site'), site, { recursive: true });
  const id = '20270101-1000-a1b2c3'; const d = path.join(site, 'relatorios', id); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(site, 'config.json'), '{"repositorio":"a/b"}');
  fs.writeFileSync(path.join(site, 'relatorios/indice.json'), JSON.stringify({ auditorias: [{ id, pedido: 'x', projeto: 'Exemplo', criada: HIST.criada, urls: HIST.entrada.urls, idioma: 'es', estado: 'concluida', resumen, falhadas: [{ url: 'https://b.exemplo/', motivo: 'erro 403' }], ficheiros: { html: 'informe-es.html', pdf: 'informe-es.pdf', xlsx: 'informe-es.xlsx', zip: 'r.zip' }, execucao: 'https://github.com/a/b/actions/runs/1' }] }));
  fs.writeFileSync(path.join(d, 'informe-es.html'), RELATORIO); fs.writeFileSync(path.join(d, 'validacao.json'), JSON.stringify(VALIDACAO));
  srv = await servidor.iniciar(site);
  const chrome = chromeDisponivel(); browser = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
});
after(async () => { if (browser) await browser.close(); if (srv) await srv.cerrar(); await fechar(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function correrAxe(page) {
  await page.evaluate(axe.source);
  const r = await page.evaluate(() => window.axe.run(document, { iframes: false, resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  return r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} (${(n.any[0] || n.all[0] || n.none[0] || {}).message || ''})`).join(' | ')}`);
}
// Contraste do texto (4,5:1) e do contorno de foco (3:1) pelo estilo calculado, forçando o estado em todos os botões e ligações
async function contrastes(page, estados) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'a[href], button, summary' });
  for (const nodeId of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: estados });
  const maus = await page.evaluate((foco) => {
    const cor = (s) => { const n = (s.match(/[\d.]+/g) || []).map(Number); return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 }; };
    const sobre = (c, f) => ({ r: c.r * c.a + f.r * (1 - c.a), g: c.g * c.a + f.g * (1 - c.a), b: c.b * c.a + f.b * (1 - c.a), a: 1 });
    const fundo = (el) => { const l = []; for (let x = el; x; x = x.parentElement) l.push(cor(getComputedStyle(x).backgroundColor)); return l.reverse().reduce((f, c) => sobre(c, f), { r: 255, g: 255, b: 255, a: 1 }); };
    const lum = (c) => { const [r, g, b] = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const out = []; let n = 0;
    for (const el of document.querySelectorAll('a[href], button, summary')) {
      if (!el.getClientRects().length || el.getAttribute('aria-disabled') === 'true') continue; n++;
      const s = getComputedStyle(el), f = fundo(el), t = razao(sobre(cor(s.color), f), f), nome = `${el.textContent.trim().slice(0, 40)} [${el.className}]`;
      if (t < 4.5) out.push(`${nome}: texto ${t.toFixed(2)}`);
      if (foco) { const c = razao(cor(s.outlineColor), fundo(el.parentElement)); if (s.outlineStyle === 'none' || parseFloat(s.outlineWidth) < 2 || c < 3) out.push(`${nome}: foco ${s.outlineStyle} ${s.outlineWidth} ${c.toFixed(2)}`); }
    }
    return { out, n };
  }, estados.includes('focus-visible'));
  for (const nodeId of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
  await cdp.detach(); assert.ok(maus.n > 3, 'poucos elementos medidos');
  return maus.out.map((x) => `${estados.join('+') || 'repouso'} · ${x}`);
}
async function verificar(page, nome, falhas) {
  for (const x of await correrAxe(page)) falhas.push(`${nome} · axe · ${x}`);
  for (const e of [[], ['hover'], ['focus', 'focus-visible'], ['hover', 'focus', 'focus-visible']]) for (const x of await contrastes(page, e)) falhas.push(`${nome} · ${x}`);
  const largo = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (largo > 0) falhas.push(`${nome} · deslocamento horizontal de ${largo} px`);
}
async function aberta(largura, endereco, pronto, api) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 800 } }); await ctx.route('https://api.github.com/**', (r) => r.fulfill(api ? api(r.request().url()) : { json: { workflow_runs: [] } })); const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); await page.goto(endereco); await page.waitForSelector(pronto); return { ctx, page, erros };
}

test('interface local: axe e contraste, com resultado, erros e diálogo', { timeout: 120000 }, async () => {
  const falhas = [];
  for (const l of LARGURAS) {
    const { ctx, page, erros } = await aberta(l, url, '#historico table');
    await verificar(page, `local ${l}`, falhas);
    await page.click(VER); await page.waitForSelector('#resultado .resumo');
    assert.match(await page.textContent('#aviso-incompleta'), /QualWeb: Contacto <b>[\s\S]*Playwright: Início[\s\S]*2 avisos/);
    await page.click('#iniciar'); await page.waitForSelector('#erros:not([hidden])');
    await page.evaluate(() => { document.querySelector('#sec-progresso').hidden = false; document.querySelector('#sec-progresso details').open = true; });
    await verificar(page, `local ${l} resultado`, falhas);
    await page.click('[data-remover="todas"]'); await page.waitForSelector('#confirmar[open]'); await verificar(page, `local ${l} diálogo`, falhas);
    assert.deepStrictEqual(erros, []); await ctx.close();
  }
  assert.deepStrictEqual(falhas, []);
});
test('interface local: mostra o relatório do auditor; sem ele, o automático', { timeout: 60000 }, async () => {
  const f = path.join(dados, HIST.id, 'informe-es-auditor.html'), { ctx, page, erros } = await aberta(1366, url, '#historico table');
  const ver = async () => { await page.click(VER); await page.waitForSelector('#resultado .moldura'); return page.getAttribute('.moldura', 'src'); };
  try {
    assert.match(await ver(), /informe-es\.html$/); fs.writeFileSync(f, RELATORIO); await page.reload(); await page.waitForSelector(VER);
    assert.match(await ver(), /informe-es-auditor\.html$/); assert.strictEqual(await page.locator('#resultado a[href$="informe-es.html"]').count(), 1, 'o automático continua à mão'); assert.deepStrictEqual(erros, []);
  } finally { fs.rmSync(f, { force: true }); await ctx.close(); }
});
test('interface local: as capturas em falta remetem para o relatório, sem inventar o motivo', { timeout: 60000 }, async () => {
  const d = path.join(dados, HIST.id, 'evidencias'); fs.mkdirSync(d);
  try {
    for (const [segunda, texto] of [[null, 'Capturas guardadas: 1 de 2. O relatório diz porque faltam as outras.'], ['b.jpg', 'Capturas guardadas: 2 de 2.']]) {
      fs.writeFileSync(path.join(d, 'indice.json'), JSON.stringify({ a: { archivo: 'a.jpg' }, b: { archivo: segunda, motivo: 'a auditoria parou antes desta captura' } }));
      const { ctx, page } = await aberta(1366, `${url}?auditoria=${HIST.id}`, '#resultado .resumo'); assert.ok((await page.locator('#mais-opcoes p').allTextContents()).includes(texto), texto); await ctx.close();
    }
  } finally { fs.rmSync(d, { recursive: true }); }
});
test('o resultado e a tabela são iguais na versão instalada e na página do GitHub', { timeout: 60000 }, async () => {
  const ler = (page) => page.evaluate(() => { const v = (e) => e.textContent.replace(/\s+/g, ' ').trim(), r = document.querySelector('#resultado').cloneNode(true); r.querySelectorAll('#mais-opcoes, .mensagem').forEach((x) => x.remove());
    return { titulos: [...r.querySelectorAll('h3')].map(v), botoes: [...r.querySelectorAll('a.botao')].map((e) => `${v(e)} [${e.className}]`), resumos: [...r.querySelectorAll('summary, dt')].map((e) => v(e).replace(/\(\d+\)$/, '')) , cabecalho: [...document.querySelectorAll('#historico thead th')].map(v), acoes: [...document.querySelectorAll('#historico button')].map((e) => v(e).split(' ').slice(0, 2).join(' ')).slice(0, 1), estilo: getComputedStyle(document.querySelector('#form button[type=submit]')).backgroundColor }; });
  const x = path.join(dados, HIST.id, 'informe-es.xlsx'); fs.writeFileSync(x, 'x');
  const a = await aberta(1366, `${url}?auditoria=${HIST.id}`, '#resultado .resumo'), b = await aberta(1366, `${srv.url}?auditoria=20270101-1000-a1b2c3`, '#resultado .resumo');
  try {
    const l = await ler(a.page); assert.ok(l.botoes.length > 4); assert.deepStrictEqual(l, await ler(b.page));
    // O ZIP traz os relatórios
    const z = await a.page.request.get(`${url}historico/${HIST.id}/relatorio.zip`); assert.deepStrictEqual(Object.keys((await require('jszip').loadAsync(await z.body())).files).sort(), ['informe-es.html', 'informe-es.pdf', 'informe-es.xlsx']);
    assert.strictEqual((await a.page.request.get(`${url}historico/nao-existe/relatorio.zip`)).status(), 404);
  } finally { fs.rmSync(x); await a.ctx.close(); await b.ctx.close(); }
});
test('checklist: axe e contraste', { timeout: 180000 }, async () => {
  const falhas = [];
  for (const l of LARGURAS) for (const q of ['', `?auditoria=${HIST.id}`]) {
    const { ctx, page, erros } = await aberta(l, `${url}validar.html${q}`, '[data-novo-erro]'); await page.click('[data-novo-erro]');
    await verificar(page, `checklist ${l}${q && ' com auditoria'}`, falhas); assert.deepStrictEqual(erros, []); await ctx.close();
  }
  assert.deepStrictEqual(falhas, []);
});
test('validação: o relatório final junta a validação a um relatório verdadeiro, em HTML e para imprimir', { timeout: 60000 }, async () => {
  const { generar } = require('../src/informe/html'), V = require('../site/validacao-nucleo'), pasta = path.join(dados, HIST.id), onde = fs.existsSync(path.join(pasta, 'informe-es.html')) ? pasta : null; assert.ok(onde, 'pasta da auditoria de exemplo');
  const pats = VALIDACAO.patrones.map((g) => ({ ...g, reglas: [{ regla: 'axe:color-contrast', herramienta: 'axe' }], paginas: [0], problemas: [], motivos: ['regla-automatica'], sugerencias: [], grupo: g.id, ocurrencias: [{ xpath: '/html[1]/body[1]/a[1]', html: '<a href="/x">x</a>', paginas: [0], fuentes: [] }] }));
  const real = generar({ datos: { patrones: pats, problemas: [], registro: [], avisosPagina: [], teclados: [], escalas: [], lecturas: [], nvda: null, ejecucion: [], criterios: VALIDACAO.criterios.map((c) => ({ ...c, estado: 'revision-pendiente' })), resumen: { incompleta: null } }, paginas: [{ nombre: 'Início', url: 'https://a.exemplo/' }], idioma: 'es', proyecto: 'Exemplo', fecha: '2027-01-01', versiones: {}, config: 'c' });
  const f = path.join(onde, 'informe-es.html'), antes = fs.readFileSync(f); fs.writeFileSync(f, real);
  try {
    const { ctx, page, erros } = await aberta(1366, `${url}validar.html?auditoria=${HIST.id}`, '[data-novo-erro]');
    await page.fill('#dn-G001', 'nota do auditor'); await page.check('input[name="d-G001"][value="erro"]');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#final-html')]); const h = fs.readFileSync(await d.path(), 'utf8');
    for (const x of ['id="validacao-manual"', 'href="#validacao-manual"', 'nota do auditor', V.T.es.titulo, 'id="confirmados"', 'id="detalle"']) assert.ok(h.includes(x), x);
    // Para imprimir: a janela de impressão não se abre no teste, mas o documento tem de ficar pronto e com tudo aberto
    await page.evaluate(() => { const o = document.createElement.bind(document); document.createElement = (n) => { const e = o(n); if (n === 'iframe') e.addEventListener('load', () => { e.contentWindow.print = () => { window.__impresso = e.contentDocument.querySelectorAll('details:not([open])').length; }; }); return e; }; });
    const classe = () => page.evaluate(() => document.querySelector('#impressao').contentDocument.body.classList.contains('pdf-anexos'));
    for (const [b, anexos] of [['#final-pdf', false], ['#final-anexos', true]]) { await page.evaluate(() => { delete window.__impresso; }); await page.click(b); await page.waitForFunction(() => window.__impresso !== undefined); assert.strictEqual(await page.evaluate(() => window.__impresso), 0); assert.strictEqual(await classe(), anexos); }
    // Os dois PDF automáticos: a leitura principal sem os anexos, e o resto no outro, sem se perder nenhuma secção
    let impressa = null; const pdf = require('../src/informe/pdf'), [p1, p2] = ['principal.pdf', 'anexos.pdf'].map((n) => path.join(tmp, n)); await pdf.generar({ rutaHtml: f, rutaPdf: p1, rutaAnexos: p2, titulo: 'T', navegador: { isConnected: () => true, newPage: async () => { const g = await browser.newPage(); g.close = async () => { impressa = g; }; return g; } } });
    // Cada número escrito é o da página onde essa parte está mesmo, no ficheiro que saiu
    const escritos = await impressa.evaluate(() => ['principal', 'anexos'].map((k) => [...document.querySelectorAll(`.pag-${k}`)].map((s) => [decodeURIComponent(s.parentElement.getAttribute('href').slice(1)), !/PDF|relatório|informe/.test(s.textContent), Number(/(\d+)$/.exec(s.textContent)[1])])));
    const [m1, m2] = [p1, p2].map((x) => pdf.paginasDe(fs.readFileSync(x))), tem = (m) => ['resumen', 'confirmados', 'confirmar', 'conclusion', 'criterios', 'detalle', 'pruebas'].filter((x) => m.has(x));
    assert.deepStrictEqual([tem(m1), tem(m2)], [['resumen', 'confirmados', 'confirmar', 'conclusion'], ['confirmar', 'criterios', 'detalle', 'pruebas']]); assert.ok(escritos[0].length > 7 && escritos[1].length > 7); for (const [k, m, o] of [[0, m1, m2], [1, m2, m1]]) for (const [id, aqui, n] of escritos[k]) assert.strictEqual(n, (aqui ? m : o).get(id), id);
    assert.ok(m1.has('t-G002') && m2.has('t-G002') && m2.has('d-G001') && m2.has('d-G002'));
    assert.deepStrictEqual(erros, []); await ctx.close();
  } finally { fs.writeFileSync(f, antes); }
});
test('página pública: axe e contraste', { timeout: 120000 }, async () => {
  const falhas = [];
  for (const l of LARGURAS) {
    const { ctx, page, erros } = await aberta(l, `${srv.url}?auditoria=20270101-1000-a1b2c3`, '#resultado .resumo');
    await page.click('#form button[type=submit]'); await page.waitForSelector('#erro-urls'); await page.evaluate(() => { document.querySelector('#sec-espera').hidden = false; });
    await verificar(page, `pública ${l}`, falhas); assert.deepStrictEqual(erros, []); await ctx.close();
  }
  assert.deepStrictEqual(falhas, []);
});

const iniciarAuditoria = async (page, projeto) => { await page.fill('#urls', 'https://a.exemplo/'); await page.fill('#projeto', projeto); await page.click('#iniciar'); await page.waitForFunction(() => /página 1 de 2/.test(document.querySelector('#fase').textContent)); };
const anuncio = (page, re) => page.waitForFunction((r) => { const a = document.querySelector('#anuncio'); return !a.closest('[hidden]') && a.getClientRects().length && new RegExp(r).test(a.textContent); }, re, { timeout: 15000 });
test('fim da auditoria: é anunciado e não rouba o foco', { timeout: 60000 }, async () => {
  const { ctx, page, erros } = await aberta(1366, url, '#historico table');
  try {
    await iniciarAuditoria(page, 'Primeira'); await page.focus('#projeto'); fs.writeFileSync(pode, '');
    await anuncio(page, 'concluída, mas incompleta'); await page.waitForSelector('#aviso-incompleta');
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'projeto');
    fs.rmSync(pode); await iniciarAuditoria(page, 'Segunda'); assert.strictEqual(await page.evaluate(() => document.activeElement.id), 't-progresso'); fs.writeFileSync(pode, '');
    await page.waitForFunction(() => document.activeElement.id === 't-resultado', null, { timeout: 15000 }); // o foco estava no progresso, que desaparece
    assert.match(await page.textContent('#resultado'), /Segunda/); assert.deepStrictEqual(erros, []);
  } finally { fs.rmSync(pode, { force: true }); await ctx.close(); }
});
test('erros do servidor: só apontam para o campo a que dizem respeito', { timeout: 60000 }, async () => {
  const { ctx, page } = await aberta(1366, url, '#historico table');
  const enviar = async (status, corpo) => { await page.route('**/api/auditorias', (r) => (r.request().method() === 'POST' ? r.fulfill({ status, json: corpo }) : r.continue())); await page.fill('#urls', 'https://a.exemplo/'); await page.click('#iniciar'); await page.waitForSelector('#erros:not([hidden])'); await page.unroute('**/api/auditorias'); return page.evaluate(() => ({ invalidos: [...document.querySelectorAll('[aria-invalid]')].map((x) => x.id), ligacoes: document.querySelectorAll('#lista-erros a').length, texto: document.querySelector('#erros').innerText, foco: document.activeElement.id })); };
  try {
    const g = await enviar(500, { erro: 'Disco cheio.' }); assert.deepStrictEqual(g.invalidos, []); assert.strictEqual(g.ligacoes, 0); assert.match(g.texto, /Não foi possível iniciar a auditoria\s+Disco cheio/); assert.strictEqual(g.foco, 'erros');
    const u = await enviar(400, { erro: 'URL inválido.', campo: 'urls' }); assert.deepStrictEqual(u.invalidos, ['urls']); assert.strictEqual(u.ligacoes, 1);
  } finally { await ctx.close(); }
});
test('ligação perdida: ao religar repõe o estado de um trabalho que já acabou', { timeout: 60000 }, async () => {
  const { ctx, page } = await aberta(1366, url, '#historico table');
  try {
    await iniciarAuditoria(page, 'Perdida'); await fechar(); await esperarPorta(); await abrirInterface();
    await anuncio(page, 'interrompida'); assert.strictEqual(await page.isVisible('#sec-progresso'), false); assert.strictEqual(await page.getAttribute('#iniciar', 'aria-disabled'), null);
    assert.match(await page.textContent('#resultado'), /Perdida[\s\S]*não foi concluída\. Foi interrompida/);
  } finally { fs.writeFileSync(pode, ''); await ctx.close(); } // deixa sair a auditoria falsa que ficou órfã
});
const esperarPorta = () => new Promise((r) => setTimeout(r, 300));

const HTML_BOM = { name: 'pagina.html', mimeType: 'text/html', buffer: Buffer.from('<!DOCTYPE html><html lang="pt"><title>x</title><link rel="stylesheet" href="a.css"><h1>Olá</h1></html>') };
const HTML_MAU = { name: 'nota.html', mimeType: 'text/html', buffer: Buffer.from('só texto') };
const ruido = () => { let s = ''; while (s.length < 30000) s += Math.random().toString(36).slice(2); return s; };
test('página pública, ficheiro HTML: valida, envia no pedido e, se for grande, dá-o a copiar', { timeout: 120000 }, async () => {
  const { validar, daIssue } = require('../scripts/github/pedido'); const falhas = [];
  for (const l of LARGURAS) {
    const { ctx, page, erros } = await aberta(l, srv.url, '#historico table');
    await page.evaluate(() => { window.abertas = []; window.open = (u) => { window.abertas.push(u); return null; }; });
    await page.check('#origem-ficheiro'); assert.strictEqual(await page.isVisible('#urls'), false);
    await page.click('#form button[type=submit]'); await page.waitForSelector('#erro-ficheiro'); assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'ficheiro');
    await page.setInputFiles('#ficheiro', HTML_MAU); await page.waitForFunction(() => /não contém código HTML/.test((document.querySelector('#erro-ficheiro') || {}).textContent)); await verificar(page, `pública ficheiro ${l}`, falhas);
    await page.setInputFiles('#ficheiro', HTML_BOM); await page.waitForFunction(() => /válido: pagina\.html.*a\.css/.test(document.querySelector('#info-ficheiro').textContent)); assert.strictEqual(await page.getAttribute('#ficheiro', 'aria-invalid'), null);
    await page.click('#form button[type=submit]'); await page.waitForFunction(() => window.abertas.length === 1);
    const u = new URL((await page.evaluate(() => window.abertas))[0]); assert.strictEqual(daIssue(u.searchParams.get('body')).html.texto, HTML_BOM.buffer.toString()); assert.strictEqual(u.searchParams.get('title'), '[Auditoria] pagina.html'); assert.ok(u.href.length < 6000); assert.strictEqual(await page.isVisible('#espera-copiar'), false);
    // Grande: não cabe na ligação
    const g = `<h1>Grande</h1><p>${ruido()}</p>`; await page.setInputFiles('#ficheiro', { ...HTML_BOM, name: 'grande.html', buffer: Buffer.from(g) }); await page.click('#form button[type=submit]'); await page.waitForSelector('#espera-copiar:not([hidden])');
    assert.strictEqual((await page.evaluate(() => window.abertas)).length, 1); const provisorio = new URL(await page.getAttribute('#espera-pedido', 'href')).searchParams.get('body');
    const corpo = await page.evaluate(() => document.querySelector('#texto-pedido').value), p = daIssue(corpo); assert.strictEqual(p.html.texto, g); assert.ok(corpo.length < 65536);
    assert.strictEqual(/"pedido"\s*:\s*"([a-z0-9]{6,40})"/.exec(provisorio)[1], p.pedido); assert.throws(() => daIssue(provisorio));
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('x')); }); await page.click('#copiar'); await page.waitForSelector('#copiar-manual:not([hidden])'); assert.strictEqual(await page.evaluate(() => getSelection().toString().length > 100 || document.activeElement.selectionEnd > 100), true);
    await verificar(page, `pública copiar ${l}`, falhas);
    // Maior do que um pedido admite
    await page.setInputFiles('#ficheiro', { ...HTML_BOM, buffer: Buffer.from(`<p>${ruido() + ruido() + ruido() + ruido()}</p>`) }); await page.waitForFunction(() => /demasiado grande.*versão instalada/.test((document.querySelector('#erro-ficheiro') || {}).textContent));
    await page.check('#origem-urls'); assert.strictEqual(await page.isVisible('#ficheiro'), false); assert.deepStrictEqual(erros, []); await ctx.close();
  }
  assert.deepStrictEqual(falhas, []); assert.ok(validar);
});
test('interface local, ficheiro HTML: recusa o que não é HTML e inicia a auditoria com um válido', { timeout: 60000 }, async () => {
  const { ctx, page, erros } = await aberta(1366, url, '#historico table');
  try {
    await page.check('#origem-ficheiro'); assert.ok(await page.isHidden('#login')); await page.setInputFiles('#ficheiro', HTML_MAU); await page.waitForFunction(() => /não contém código HTML/.test(document.querySelector('#info-ficheiro').textContent));
    await page.click('#iniciar'); await page.waitForSelector('#erro-ficheiro'); assert.strictEqual(await page.getAttribute('#ficheiro', 'aria-invalid'), 'true');
    await page.setInputFiles('#ficheiro', HTML_BOM); await page.waitForFunction(() => /válido: pagina\.html/.test(document.querySelector('#info-ficheiro').textContent));
    fs.writeFileSync(pode, ''); await page.click('#iniciar'); await anuncio(page, 'concluída'); assert.match(await page.textContent('#resultado'), /HTML pagina\.html/); assert.deepStrictEqual(erros, []);
  } finally { fs.rmSync(pode, { force: true }); await ctx.close(); }
});

test('interface local, login: pede-o, espera por «Já entrei» e volta a pedir se a sessão não servir', { timeout: 90000 }, async () => {
  const falhas = [];
  for (const l of LARGURAS) {
    const { ctx, page, erros } = await aberta(l, url, '#historico table');
    try {
      assert.ok(await page.isHidden('#login-url')); assert.strictEqual((await page.request.post(`${url}api/trabalho/continuar`, { headers: { 'X-Auditoria': '1' } })).status(), 409);
      await page.check('#login'); await page.fill('#urls', 'https://a.exemplo/conta'); await page.fill('#login-url', 'a.exemplo'); await page.click('#iniciar'); await page.waitForSelector('#erro-login-url'); await verificar(page, `login erro ${l}`, falhas);
      await page.fill('#login-url', 'https://a.exemplo/entrar'); await page.click('#iniciar'); await page.waitForSelector('#login-espera:not([hidden])'); await anuncio(page, 'À espera do login');
      assert.match(await page.textContent('#registo'), /--login https:\/\/a\.exemplo\/entrar/); await verificar(page, `login à espera ${l}`, falhas);
      // Recarregar a página a meio não perde o botão
      await page.reload(); await page.waitForSelector('#login-espera:not([hidden])');
      await page.focus('#login-continuar'); await page.keyboard.press('Enter'); await page.waitForSelector('#login-espera', { state: 'hidden' }); assert.strictEqual(await page.evaluate(() => document.activeElement.id), 't-progresso');
      await page.waitForFunction(() => /A sessão não foi aceite/.test(document.querySelector('#fase').textContent)); await anuncio(page, 'A sessão não foi aceite');
      fs.writeFileSync(pode, ''); await page.click('#login-continuar'); await anuncio(page, 'concluída'); assert.match(await page.textContent('#resultado'), /Páginas com login/); assert.ok(await page.isHidden('#sec-progresso')); assert.deepStrictEqual(erros, []);
    } finally { fs.rmSync(pode, { force: true }); await ctx.close(); }
  }
  assert.deepStrictEqual(falhas, []);
});

test('página pública: a auditoria removida sai logo da tabela, não volta ao recarregar e só se dá por removida quando deixa de estar publicada', { timeout: 60000 }, async () => {
  const { ctx, page, erros } = await aberta(1280, srv.url, '#historico tbody tr'); await ctx.route('https://github.com/**', (r) => r.fulfill({ body: 'ok' }));
  const n = () => page.evaluate(() => document.querySelectorAll('#historico tbody tr').length), aviso = (re) => page.waitForFunction((r) => new RegExp(r).test(document.querySelector('#remocao').textContent), re);
  const antes = await n(), id = await page.getAttribute('#historico [data-remover]', 'data-remover');
  const remover = async () => { await page.click(`[data-remover="${id}"]`); await page.click('#confirmar-sim'); };
  await remover(); assert.strictEqual(await n(), antes - 1); await aviso('confirme no GitHub'); assert.doesNotMatch(await page.textContent('#remocao'), /removida\./);
  await page.reload(); await page.waitForSelector('#repor:not([hidden])'); assert.strictEqual(await n(), antes - 1, 'continua fora depois de recarregar');
  await page.click('#repor'); assert.strictEqual(await n(), antes); assert.ok(await page.isHidden('#repor'));
  // Sem confirmação no GitHub, volta
  await remover(); await page.evaluate(() => { const k = 'auditorias-a-remover', x = JSON.parse(localStorage.getItem(k)); for (const i in x) x[i].t -= 3600000; localStorage.setItem(k, JSON.stringify(x)); });
  await page.reload(); await aviso('não foi confirmada'); assert.strictEqual(await n(), antes);
  // Já não está publicada
  await remover(); await ctx.route('**/relatorios/indice.json*', async (r) => { const x = await r.fetch(), d = await x.json(); d.auditorias = d.auditorias.filter((a) => a.id !== id); await r.fulfill({ json: d }); });
  await page.reload(); await aviso('^Auditoria removida\\.$'); assert.ok(await page.isHidden('#repor')); assert.deepStrictEqual(erros, []); await ctx.close();
});
test('página pública: mostra o relatório do auditor; sem ele, o automático', { timeout: 60000 }, async () => {
  for (const auditor of [undefined, 'informe-es-auditor.html']) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } }); await ctx.route('https://api.github.com/**', (r) => r.fulfill({ json: { workflow_runs: [] } })); await ctx.route('**/informe-es-auditor.html', (r) => r.fulfill({ contentType: 'text/html', body: RELATORIO }));
    await ctx.route('**/relatorios/indice.json*', async (r) => { const x = await r.fetch(), d = await x.json(); d.auditorias[0].ficheiros.auditor = auditor; await r.fulfill({ json: d }); });
    const page = await ctx.newPage(); await page.goto(`${srv.url}?auditoria=20270101-1000-a1b2c3`); await page.waitForSelector('#resultado .moldura');
    assert.match(await page.getAttribute('.moldura', 'src'), auditor ? /informe-es-auditor\.html$/ : /informe-es\.html$/); assert.deepStrictEqual(await correrAxe(page), []); await ctx.close();
  }
});
test('página pública: a tabela cabe sem deslocamento horizontal em qualquer largura', { timeout: 60000 }, async () => {
  for (const l of [320, 640, 768, 961, 1024, 1280, 1600]) {
    const { ctx, page } = await aberta(l, srv.url, '#historico tbody tr');
    const m = await page.evaluate(() => { const d = document.querySelector('#regiao-historico'), r = d.getBoundingClientRect().right; return { regiao: d.scrollWidth - d.clientWidth, pagina: document.documentElement.scrollWidth - innerWidth, fora: [...d.querySelectorAll('*')].filter((e) => !e.closest('.visualmente-oculto, thead') && e.getBoundingClientRect().right > r + 1).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right - r)}`).slice(0, 5) }; });
    assert.deepStrictEqual(m, { regiao: 0, pagina: 0, fora: [] }, `largura ${l}`); await ctx.close();
  }
});
test('página pública: a tabela acompanha uma auditoria a decorrer sem recarregar, sem perder o foco e sem inventar progresso', { timeout: 60000 }, async () => {
  const agora = Date.now(), iso = (s) => new Date(agora + s * 1000).toISOString(), falhas = [];
  const run = { id: 77, display_title: '[Auditoria] Câmara <b>', event: 'issues', status: 'in_progress', conclusion: null, created_at: iso(-125), run_started_at: iso(-125), updated_at: iso(0), html_url: 'https://github.com/a/b/actions/runs/77' };
  const issue = { title: run.display_title, created_at: iso(-128), body: `x\n\`\`\`json\n${JSON.stringify({ urls: ['https://a.pt/1', 'https://a.pt/2', 'https://a.pt/3', 'https://a.pt/4'] })}\n\`\`\`` };
  const j = (name, status, conclusion, passo) => ({ name, status, conclusion, started_at: iso(-60), completed_at: conclusion && iso(-5), steps: passo ? [{ name: passo, status: 'in_progress', started_at: iso(-30) }] : [] });
  let jobs = [j('pedido', 'completed', 'success'), j('nvda', 'in_progress'), j('analisar (1)', 'completed', 'success'), j('analisar (2)', 'in_progress', null, 'Analisar o lote')], limite = false;
  const api = (u) => (limite ? { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600), 'access-control-expose-headers': '*' }, json: {} } : { json: /jobs/.test(u) ? { jobs } : /issues/.test(u) ? [issue] : /runs\?/.test(u) ? { workflow_runs: [run] } : run });
  for (const l of LARGURAS) {
    jobs = jobs.slice(0, 4); limite = false; jobs[3] = j('analisar (2)', 'in_progress', null, 'Analisar o lote');
    const { ctx, page, erros } = await aberta(l, srv.url, '#historico progress', api);
    const celulas = () => page.evaluate(() => [...document.querySelector('#historico tbody tr').children].map((c) => c.innerText.trim()));
    let c = await celulas(); assert.match(c[0], /Câmara <b>/); assert.strictEqual(c[1], 'A analisar páginas'); assert.match(c[2], /33 %\s*\(3 de 9 tarefas\)/); assert.strictEqual(c[3], '2 de 4'); assert.match(c[2], /Há 2 min/); assert.strictEqual(c.length, 7);
    await verificar(page, `pública a decorrer ${l}`, falhas);
    // A espera de um minuto salta-se com um relógio adiantado
    const avancar = () => page.evaluate(() => { const d = Date.now; const t = d() + 400000; window.__soma = (window.__soma || 0) + 400000; Date.now = () => d() + 400000; return t; });
    await page.focus('#historico tbody tr a'); jobs[3] = j('analisar (2)', 'completed', 'success'); await avancar();
    await page.waitForFunction(() => /Em execução/.test(document.querySelector('#historico tbody tr').innerText), null, { timeout: 12000 });
    c = await celulas(); assert.strictEqual(c[3], '4 de 4'); assert.match(c[2], /55 %\s*\(5 de 9 tarefas\)/); assert.match(await page.textContent('#anuncio-estado'), /Câmara <b>: Em execução/);
    assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.foco), 'gr77', 'o foco fica na mesma ligação');
    limite = true; await avancar(); await page.waitForFunction(() => /limite de consultas/.test(document.querySelector('#verificado').textContent), null, { timeout: 12000 });
    assert.match((await celulas())[1], /Em execução/); assert.deepStrictEqual(erros, []); await ctx.close();
  }
  assert.deepStrictEqual(falhas, []);
});
