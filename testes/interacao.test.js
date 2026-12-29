'use strict';
// Interação: cada verificação tem um caso em que tem de assinalar e outro em que não pode. O servidor conta o que recebe: nunca pode chegar um envio.
const { test, before, after } = require('node:test'); const assert = require('node:assert'); const http = require('http');
const { chromeDisponivel } = require('../src/chrome'); const { chromium } = require('playwright');
const { interagir } = require('../src/motores/interacao'); const { limitador } = require('../src/paralelo'); const complementares = require('../src/motores/complementares');
const localizador = require('../src/localizador'); const carregar = require('../src/carregar'); const { indicadorFoco } = require('../src/motores/navegador');

const doc = (corpo, css = '') => `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>T</title><style>body{font:16px sans-serif}[hidden]{display:none}#p{position:fixed;inset:0;background:#fff}${css}</style></head><body>${corpo}</body></html>`;
const LIGACOES = Array.from({ length: 10 }, (_, i) => `<a href="/l${i}">Ligação ${i}</a> `).join('');
const PAGINAS = {
  '/rato': doc(`<div id="m">Menu</div>${LIGACOES}<div id="p" hidden><p>Entrada um</p><p>Entrada dois</p></div><script>m.addEventListener('click',()=>{p.hidden=!p.hidden})</script>`),
  '/bom': doc(`<a href="#c">Saltar para o conteúdo</a><button type="button" id="m" aria-expanded="false">Menu</button><div id="p" hidden><a href="/x">Entrada um</a><a href="/y">Entrada dois</a></div><main id="c"><h1>Título</h1>${LIGACOES}<label for="q">Pesquisar</label><input id="q"></main>
    <script>m.addEventListener('click',()=>{p.hidden=false;p.firstChild.focus()});addEventListener('keydown',(e)=>{if(e.key==='Escape')p.hidden=true;if(e.key==='Tab'&&!p.hidden){e.preventDefault();(document.activeElement===p.firstChild?p.lastChild:p.firstChild).focus()}})</script>`),
  '/envia': doc(`<form method="post" action="/recebe"><input id="q" placeholder="Pesquisar"></form><p class="t">Últimas notícias</p>${LIGACOES}<p>${'texto normal '.repeat(30)}</p><div id="ap">Apagar tudo</div>
    <script>q.addEventListener('input',()=>{q.disabled=true;fetch('/recebe',{method:'POST',body:'x'});q.form.submit();q.form.requestSubmit()});ap.addEventListener('click',()=>{fetch('/apagar',{method:'POST'});navigator.sendBeacon('/recebe','x');location='/fora'});addEventListener('keydown',(e)=>{if(e.key==='s'&&e.target===document.body)document.body.append('aberto'),q.focus()})</script>`, '.t{font-size:28px}'),
  '/age': doc(`<div id="m">Opções</div><script>m.addEventListener('click',()=>{fetch('/recebe',{method:'POST'});navigator.sendBeacon('/recebe','x');location='/fora'})</script>`),
  '/canais': doc(`<div id="a">Abrir janela</div><div id="b">Abrir moldura</div><div id="c">Abrir ligação viva</div><div id="d">Abrir lista</div><div id="e">Añadir al carrito</div><input id="q" aria-label="Q"><iframe id="f" srcdoc="x"></iframe>
    <script>const w=new WebSocket('ws://'+location.host+'/ws');a.addEventListener('click',()=>{open('/sai-janela')});b.addEventListener('click',()=>{f.src='/sai-moldura';new Image().src='/sai-imagem'});c.addEventListener('click',()=>{w.send('segredo');try{new WebSocket('ws://'+location.host+'/sai-ws')}catch(x){}});
    d.addEventListener('click',()=>{fetch('/sai-lista?id=7')});e.addEventListener('click',()=>{fetch('/sai-carrinho')});q.addEventListener('input',()=>{fetch('/sai-sugestao?q='+q.value)})</script>`),
  '/alternativa': doc(`<div><div id="m">Seguinte</div><button type="button" id="n">Avançar</button></div><div id="p" hidden><p>Diapositivo dois</p></div><script>const v=()=>{p.hidden=false};m.addEventListener('click',v);n.addEventListener('click',v)</script>`),
  '/carrossel': doc(`<div id="m">Zona</div><ul id="l"></ul><script>m.addEventListener('click',()=>{});let i=0;setInterval(()=>{l.innerHTML='<li>Diapositivo '+(++i)+'</li>'},300)</script>`, '#l li{height:20px}'),
  '/insiste': doc(`<div id="m">Zona</div><img id="g"><script>m.addEventListener('click',()=>{g.onerror=()=>{g.src='/falta.png?'+Math.random()};g.src='/falta.png';fetch('https://busca.exemplo.invalid/q')})</script>`),
  '/semtipo': doc(`<button id="m" aria-expanded="false">Menu</button><div id="p" hidden><a href="/x">Entrada</a></div><script>m.addEventListener('click',()=>{p.hidden=false})</script>`),
  '/salto': doc(`<a class="s" href="#c">Saltar</a><a class="f" href="/z">Escondida</a><a href="/y">Normal</a><main id="c">x</main>`, '.s,.f{position:absolute;left:-999px}.s{transition:left .3s}.s:focus{left:0}'),
  '/foco': doc(`<style>.n:focus{outline:none}</style><button class="n" id="a">Sem indicador</button><button id="b">Com indicador</button><input class="n" id="c"><div style="margin-top:80px"><button class="n" id="d">Longe</button></div><i id="s" style="position:fixed;right:0;bottom:0"></i><script>d.onfocus=()=>{s.textContent='foco em d'}</script>`)
};
let srv, base, b; const pedidos = [];
before(async () => {
  srv = http.createServer((q, r) => { q.on('error', () => {}); pedidos.push(`${q.method} ${q.url}`); r.setHeader('content-type', 'text/html'); r.end(PAGINAS[q.url] || doc('outra')); });
  srv.on('upgrade', (q, s) => { pedidos.push(`WS ${q.url}`); s.on('error', () => {}); s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${require('crypto').createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`); s.on('data', (d) => { if ((d[0] & 15) === 1) pedidos.push('WS mensagem'); }); });
  base = await new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${srv.address().port}`)));
  const c = chromeDisponivel(process.env.CHROME_PATH); b = await chromium.launch({ headless: true, ...(typeof c === 'string' ? { executablePath: c } : {}) });
});
after(async () => { if (b) await b.close(); if (srv) { srv.closeAllConnections(); srv.close(); } });

const abrir = async (p, viewport) => { const ctx = await b.newContext({ viewport }), page = await ctx.newPage(); await ctx.addInitScript(`${localizador.FONTE}\n${carregar.FONTE_CALMA}`); await page.goto(base + p.url); return { ctx, page, url: page.url(), renovar() {} }; };
async function correr(url) {
  const res = [], ejs = {}, avisos = [], limites = [], r = (regla, x) => ({ regla, ...x }), ej = (k, v, n) => { ejs[k] = v; };
  const decidir = (regla, l, m, ha = true) => { l.forEach((i) => res.push(r(regla, { veredicto: 'revisar', probable: !!i.probable, mensaje: m(i), elemento: i }))); ej(regla, l.length ? 'warning' : ha ? 'passed' : 'inapplicable'); };
  const { oyentes, UTIL } = complementares; await interagir({ abrir, pagina: { url }, viewport: { width: 1000, height: 700 }, util: UTIL, oyentes, correr: limitador(4) }, () => ({ res, r, ej, decidir, avisos, limites }));
  assert.deepStrictEqual(avisos, []); return { ejs, limites, de: (k) => res.filter((x) => x.regla === k) };
}
test('menu só com o rato: falha provada, e o foco passa por trás do painel', { timeout: 60000 }, async () => {
  const { de, ejs } = await correr('/rato'); assert.deepStrictEqual(de('menu-raton').map((x) => x.veredicto), ['fallo']); assert.match(de('menu-raton')[0].mensaje, /Entrada um/);
  assert.strictEqual(de('menu-foco-detras').length, 1); assert.strictEqual(ejs['saltar-bloques'], 'warning');
});
test('página bem feita: menu com botão, salto, títulos e etiqueta não dão nenhum resultado', { timeout: 60000 }, async () => {
  const { ejs } = await correr('/bom'); assert.deepStrictEqual(ejs, { 'saltar-bloques': 'passed', 'titulo-visual': 'passed', 'campo-sin-etiqueta': 'passed', 'menu-raton': 'passed', 'menu-foco-detras': 'passed', 'escribir-cambia': 'passed', 'atajo-global': 'passed' });
});
test('escrita, atalho, título visual e campo sem etiqueta: assinalados; o servidor não recebe nenhum envio', { timeout: 60000 }, async () => {
  pedidos.length = 0; const { de } = await correr('/envia');
  assert.deepStrictEqual(de('escribir-cambia').map((x) => [x.veredicto, x.probable]), [['revisar', true]]); assert.match(de('escribir-cambia')[0].mensaje, /pierde el foco.*envío automático/);
  assert.strictEqual(de('atajo-global').length, 1); assert.match(de('titulo-visual')[0].mensaje, /28 px/); assert.strictEqual(de('titulo-visual').length, 1); assert.match(de('campo-sin-etiqueta')[0].mensaje, /Pesquisar/);
  await correr('/age'); // um clique que envia e navega
  assert.deepStrictEqual(pedidos.filter((p) => !/^GET \/(envia|age|favicon\.ico)$/.test(p)), []);
});
test('indicador de foco: prova só se nada muda no ecrã; o cursor de um campo conta como indicador', { timeout: 60000 }, async () => {
  const { ctx, page } = await abrir({ url: '/foco' }, { width: 800, height: 600 }); await page.evaluate(localizador.FONTE); await page.keyboard.press('Shift');
  const v = {}; for (const id of 'abcd') v[id] = await indicadorFoco(page, await page.evaluate((i) => window.__xp(document.getElementById(i)), id)); await ctx.close();
  assert.deepStrictEqual([v.a.visible, v.a.probado, v.b.visible, v.c.visible, v.d.visible, v.d.probado], [false, true, true, true, false, false]);
});
test('nenhum canal sai: janela, moldura, imagem, WebSocket, fetch de leitura; e o que ficou por ver é declarado', { timeout: 90000 }, async () => {
  pedidos.length = 0; const { limites, ejs } = await correr('/canais');
  assert.deepStrictEqual(pedidos.filter((p) => /sai-|mensagem/.test(p)), []); assert.ok(pedidos.includes('WS /ws'), 'a ligação da própria página existe');
  assert.ok(limites.some((l) => /menus: 1 controlo pediu/.test(l)), limites.join()); assert.ok(limites.some((l) => /por precaução/.test(l))); assert.ok(limites.some((l) => /^escrita: ao escrever/.test(l)));
  assert.strictEqual(ejs['escribir-cambia'], 'warning'); assert.strictEqual(ejs['menu-raton'], 'warning');
});
test('menu só com o rato: não se dá por provado se há alternativa por teclado ou se a página muda sozinha', { timeout: 60000 }, async () => {
  const [a, c, s] = await Promise.all(['/alternativa', '/carrossel', '/semtipo'].map(correr));
  assert.deepStrictEqual(a.de('menu-raton').map((x) => x.veredicto), ['revisar']); assert.ok(c.de('menu-raton').every((x) => x.veredicto === 'revisar'));
  assert.strictEqual(s.ejs['menu-raton'], 'passed', 'um <button> sem type, fora de um formulário, também se abre');
});
test('foco fora do ecrã: uma ligação de salto com transição não é falha; uma que nunca entra é', { timeout: 60000 }, async () => {
  const teclado = require('../src/motores/teclado'), ctx = await b.newContext({ viewport: { width: 900, height: 600 } }), page = await ctx.newPage(); await ctx.addInitScript(`${localizador.FONTE}\n${carregar.FONTE_CALMA}`); await page.goto(`${base}/salto`);
  await page.evaluate(complementares.UTIL); const p = await teclado.percorrer(page, { medir: complementares.MEDIR }); await ctx.close();
  assert.deepStrictEqual(p.pasos.map((f) => [f.nombre, f.fuera]), [['Saltar', false], ['Escondida', true], ['Normal', false]]);
});
test('menu só com o rato: um carrossel lento que muda logo a seguir ao primeiro clique não é prova', { timeout: 60000 }, async () => {
  // Muda uma só vez, 1200 ms depois de o rato entrar em cena: na primeira carga coincide com o clique; na segunda, com 2600 ms de espera, vê-se que muda sozinho
  PAGINAS['/lento'] = doc(`<div id="m">Zona</div><ul id="l"></ul><script>m.addEventListener('click',()=>{});let t0=0;const v=()=>{if(window.__i&&!t0)t0=Date.now();if(t0&&Date.now()-t0>1200&&!l.children.length)l.innerHTML='<li>Promoção</li>';else setTimeout(v,20)};v()</script>`);
  const { de } = await correr('/lento'); assert.ok(de('menu-raton').every((x) => x.veredicto === 'revisar'), JSON.stringify(de('menu-raton')));
});
test('pedidos que se repetem ao falhar não prendem o fecho, e o conteúdo de outro domínio é declarado', { timeout: 40000 }, async () => {
  const t0 = Date.now(), { limites } = await correr('/insiste'); assert.ok(Date.now() - t0 < 20000); assert.ok(limites.some((l) => /menus: 1 controlo pediu/.test(l)), limites.join());
});
