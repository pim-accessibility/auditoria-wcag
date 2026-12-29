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
  // Um controlo ali ao lado que não abre o mesmo, e outro ainda que tem o mesmo conteúdo só em ligações do rodapé
  '/vizinho': doc(`<div><div id="m">Escolher</div><a href="#x" id="n">Outra coisa</a></div>${LIGACOES}<div id="p" hidden><a href="/regras">Regras</a><a href="/estatutos">Estatutos</a></div><p id="o" hidden>Texto do vizinho</p><script>m.addEventListener('click',()=>{p.hidden=false});n.addEventListener('click',()=>{o.hidden=false})</script>`),
  // Abre só por o foco chegar à ligação do lado; e um painel cujas entradas «#» não se confundem com um «Topo» que também é «#»
  '/foca': doc(`<ul><li><a href="/produtos">Produtos</a><span id="m">▼</span><ul id="l"><li>Cadeiras</li><li>Mesas</li></ul></li></ul><script>m.addEventListener('click',()=>{l.style.display='block'})</script>`, '#l{display:none}li:focus-within>#l{display:block}'),
  '/cardinal': doc(`<div id="m">Escolher</div><div id="p" hidden><a href="#">Regras</a><a href="#">Ver mais</a></div><footer style="position:relative;z-index:2"><a href="#">Topo</a> <a href="/noticias">Ver mais</a></footer><script>m.addEventListener('click',()=>{p.hidden=false})</script>`, '#p{bottom:200px!important}'),
  // Submenus que abrem ao passar o rato: sem alternativa, também com o foco, e com uma ligação própria que leva a outra página
  '/paira': doc('<div class="h"><span>Lojas</span><div class="s"><a href="/paris">Paris</a> <a href="/lyon">Lyon</a></div></div>', '.h{width:200px}.s{display:none}.h:hover .s{display:block}'),
  '/pairafoco': doc('<ul><li class="h"><a href="/lojas">Lojas</a><div class="s"><a href="/paris">Paris</a> <a href="/lyon">Lyon</a></div></li></ul>', '.s{display:none}.h:hover .s,.h:focus-within .s{display:block}'),
  // Submenu fechado fora do ecrã: Tab chega às ligações sem se verem. E o mesmo num menu que abre com um clique
  '/pairafora': doc('<ul><li class="h"><span>Lojas</span><div class="s"><a href="/paris">Paris</a> <a href="/lyon">Lyon</a></div></li></ul>', '.s{position:absolute;left:-999px}.h{width:200px}.h:hover .s{left:0}'),
  '/clicafora': doc('<div id="m">Lojas</div><div id="s"><a href="/paris">Paris</a> <a href="/lyon">Lyon</a></div><script>m.addEventListener("click",()=>{s.style.left="0"})</script>', '#s{position:absolute;left:-999px}'),
  // Oito itens, cada um com o seu botão que abre o submenu com o teclado
  '/pairabotoes': doc(`<ul>${Array.from({ length: 8 }, (_, i) => `<li class="h"><a href="/i${i}">Item ${i}</a><button type="button" aria-expanded="false" onclick="this.nextElementSibling.style.display='block'">Submenu ${i}</button><div class="s"><a href="/a${i}">Filho a${i}</a></div></li>`).join('')}</ul>`, 'li{height:30px}.s{display:none}.h:hover .s{display:block}'),
  // Atraso ao receber o foco, CSS aninhado, conteúdo pedido ao servidor, menu tapado, componente com shadow DOM
  '/pairalento': doc('<ul><li class="h"><a href="/lojas">Lojas</a><div class="s" id="s"><a href="/paris">Paris</a></div></li></ul><script>document.querySelector(".h a").addEventListener("focus",()=>setTimeout(()=>{s.style.display="block"},300))</script>', '.s{display:none}.h:hover .s{display:block}'),
  '/pairaninho': doc('<div class="h"><span>Lojas</span><div class="s"><a href="/paris">Paris</a></div></div>', '.h{width:200px;& .s{display:none}&:hover .s{display:block}}'),
  '/pairapede': doc('<div class="h" id="h"><span>Lojas</span><div class="s" id="s"><a href="/paris">Paris</a></div></div><script>h.addEventListener("mouseenter",()=>{fetch("/sai-menu").then(()=>{s.style.display="block"})})</script>', '.h{width:200px}.s{display:none}'),
  '/pairatapado': doc('<div class="h"><span>Lojas</span><div class="s"><a href="/paris">Paris</a></div></div><div style="position:fixed;inset:0;background:#fff">Aviso de cookies</div><x-menu id="x"></x-menu><script>x.attachShadow({mode:"open"}).innerHTML="<button>Menu</button>"</script>', '.h{width:200px}.s{display:none}.h:hover .s{display:block}'),
  '/pairaliga': doc('<ul><li class="h" id="h"><a href="/lojas">Lojas</a><div class="s" id="s"><a href="/paris">Paris</a> <a href="/lyon">Lyon</a></div></li></ul><script>h.addEventListener("mouseenter",()=>{s.style.display="block"});h.addEventListener("mouseleave",()=>{s.style.display=""})</script>', '.s{display:none}'),
  // Um contentor focável só por programa, ou um separador aberto, não dá teclado ao que está lá dentro
  '/principal': doc(`<main tabindex="-1"><div role="tabpanel" tabindex="0"><div id="m">Escolher</div><div id="p" hidden><a href="/regras">Regras</a></div></div></main><script>m.addEventListener('click',()=>{p.hidden=false})</script>`),
  '/setas': doc(`<div role="menu"><div role="menuitem" tabindex="-1"><span id="m">Escolher</span></div></div><div id="p" hidden><a href="/regras">Regras</a></div><script>m.addEventListener('click',()=>{p.hidden=false})</script>`),
  '/rodape': doc(`<div id="m">Escolher</div><div id="p" hidden><a href="/regras">Regras</a><a href="/estatutos">Estatutos</a></div><footer style="position:relative;z-index:2"><a href="/node/1">Regras</a> <a href="/estatutos">Estatutos</a></footer><script>m.addEventListener('click',()=>{p.hidden=false})</script>`, '#p{bottom:200px!important}'),
  '/perigo': doc(`<div><div id="m">Escolher</div><button type="button" id="n">Apagar tudo</button></div><div id="p" hidden><p>Regras</p></div><script>m.addEventListener('click',()=>{p.hidden=false});n.addEventListener('click',()=>{fetch('/apagou',{method:'POST'})})</script>`),
  '/carrossel': doc(`<div id="m">Zona</div><ul id="l"></ul><script>m.addEventListener('click',()=>{});let i=0;setInterval(()=>{l.innerHTML='<li>Diapositivo '+(++i)+'</li>'},300)</script>`, '#l li{height:20px}'),
  '/insiste': doc(`<div id="m">Zona</div><img id="g"><script>m.addEventListener('click',()=>{g.onerror=()=>{g.src='/falta.png?'+Math.random()};g.src='/falta.png';fetch('https://busca.exemplo.invalid/q')})</script>`),
  '/semtipo': doc(`<button id="m" aria-expanded="false">Menu</button><div id="p" hidden><a href="/x">Entrada</a></div><script>m.addEventListener('click',()=>{p.hidden=false})</script>`),
  '/salto': doc(`<a class="s" href="#c">Saltar</a><a class="f" href="/z">Escondida</a><a href="/y">Normal</a><main id="c">x</main>`, '.s,.f{position:absolute;left:-999px}.s{transition:left .3s}.s:focus{left:0}'),
  '/foco': doc(`<style>.n:focus{outline:none}</style><button class="n" id="a">Sem indicador</button><button id="b">Com indicador</button><input class="n" id="c"><div style="margin-top:80px"><button class="n" id="d">Longe</button></div><i id="s" style="position:fixed;right:0;bottom:0"></i><script>d.onfocus=()=>{s.textContent='foco em d'}</script>`)
};
let srv, base, b; const pedidos = [];
before(async () => {
  srv = http.createServer((q, r) => { q.on('error', () => {}); pedidos.push(`${q.method} ${q.url}`); r.setHeader('content-type', /\.css$/.test(q.url) ? 'text/css' : 'text/html'); r.end(PAGINAS[q.url] || doc('outra')); });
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
test('menu só com o rato: um controlo próximo só conta como alternativa se abrir o mesmo com o teclado', { timeout: 90000 }, async () => {
  const [v, r, p, a] = await Promise.all(['/vizinho', '/rodape', '/perigo', '/alternativa'].map(correr)), de = (x) => x.de('menu-raton').map((y) => [y.veredicto, y.acceso, y.probable]);
  assert.deepStrictEqual(de(v), [['fallo', undefined, true]]); assert.deepStrictEqual(de(r), [['revisar', 'enlaces', false]]); assert.deepStrictEqual(de(p), [['revisar', 'sin-probar', true]]); assert.deepStrictEqual(de(a), [['revisar', 'control', false]]);
  assert.ok(!pedidos.some((x) => /apagou/.test(x)), 'nunca se carrega num controlo perigoso para o experimentar');
});
test('menu só com o rato: se abre ao focar a ligação do lado não é falha; ligações «#» e nomes genéricos não são alternativa', { timeout: 90000 }, async () => {
  const [f, c] = await Promise.all(['/foca', '/cardinal'].map(correr)), de = (x) => x.de('menu-raton').map((y) => [y.veredicto, y.acceso]);
  assert.deepStrictEqual(de(f), [['revisar', 'control']]); assert.deepStrictEqual(de(c), [['fallo', undefined]]);
});
test('submenu ao passar o rato: falha se o teclado não o abre, nada se o foco o abre, por confirmar se a ligação leva a outra página', { timeout: 90000 }, async () => {
  const [a, b, c] = await Promise.all(['/paira', '/pairafoco', '/pairaliga'].map(correr)), de = (x) => x.de('menu-raton').map((y) => [y.veredicto, y.acceso]);
  assert.deepStrictEqual(de(a), [['fallo', undefined]]); assert.match(a.de('menu-raton')[0].mensaje, /^Al pasar el ratón se muestran 2 textos nuevos \(«Paris», «Lyon»\), pero el teclado no los muestra/);
  assert.deepStrictEqual(de(b), []); assert.strictEqual(b.ejs['menu-raton'], 'passed'); assert.deepStrictEqual(de(c), [['revisar', 'pagina']]);
});
test('submenu: ligações que recebem o foco sem se ver nunca confirmam 2.1.1; cada item experimenta primeiro o seu próprio botão; o foco tem o mesmo tempo que o rato', { timeout: 120000 }, async () => {
  const [a, b, c, d] = await Promise.all(['/pairafora', '/clicafora', '/pairabotoes', '/pairalento'].map(correr)), de = (x) => x.de('menu-raton').map((y) => [y.veredicto, y.acceso, y.probable]);
  assert.deepStrictEqual(de(a), [['revisar', 'oculto', false]]); assert.deepStrictEqual(de(b), [['revisar', 'oculto', false]]); assert.match(a.de('menu-raton')[0].mensaje, /reciben el foco con Tab, pero sin verse/);
  assert.deepStrictEqual(de(c), []); assert.deepStrictEqual(de(d), []);
});
test('submenu: lê CSS aninhado e folhas importadas, e declara o que não conseguiu ver', { timeout: 120000 }, async () => {
  // «localhost» é outra origem: a folha importada de lá não se pode ler
  const css = '.h{width:200px}.s{display:none}.h:hover .s{display:block}', menu = '<div class="h"><span>Lojas</span><div class="s"><a href="/paris">Paris</a></div></div>';
  PAGINAS['/m.css'] = css; PAGINAS['/pairaimporta'] = doc(menu, '').replace('<style>', '<style>@import "/m.css";'); PAGINAS['/pairaalheia'] = doc(menu, '').replace('<style>', `<style>@import "${base.replace('127.0.0.1', 'localhost')}/m.css";`);
  const [n, i, p, t, x] = await Promise.all(['/pairaninho', '/pairaimporta', '/pairapede', '/pairatapado', '/pairaalheia'].map(correr)), v = (q) => q.de('menu-raton').map((y) => y.veredicto);
  assert.deepStrictEqual([v(n), v(i)], [['fallo'], ['fallo']]);
  assert.ok(p.limites.some((l) => /1 controlo pediu conteúdo/.test(l)), p.limites.join()); assert.ok(!pedidos.some((q) => /sai-menu/.test(q)));
  assert.ok(t.limites.some((l) => /1 elemento com submenu estava tapado/.test(l)) && t.limites.some((l) => /1 componente com shadow DOM/.test(l)), t.limites.join()); assert.ok(x.limites.some((l) => /1 folha de estilo de outro domínio/.test(l)), x.limites.join());
  for (const q of [p, t, x]) assert.strictEqual(q.ejs['menu-raton'], 'warning');
});
test('controlo só para rato dentro de um contentor com tabindex: não fica escondido; numa opção de menu com setas, não é falha', { timeout: 90000 }, async () => {
  const [p, s] = await Promise.all(['/principal', '/setas'].map(correr)); assert.deepStrictEqual(p.de('menu-raton').map((y) => y.veredicto), ['fallo']); assert.deepStrictEqual(s.de('menu-raton'), []);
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
