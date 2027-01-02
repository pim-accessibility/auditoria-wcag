'use strict';
// Regressão dos motores: cada defeito corrigido tem um caso em que tem de assinalar e outro em que não pode.
// Um só browser de cada vez: primeiro o dos motores próprios, depois o das capturas e por fim o do QualWeb.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { chromeDisponivel } = require('../src/chrome');
const navegador = require('../src/motores/navegador');
const teclado = require('../src/motores/teclado');
const { medirContraste, semFoto, comFoto } = require('../src/motores/contraste');
const { medirReflow } = require('../src/motores/reflow');
const { correrAxe } = require('../src/motores/axe');
const localizador = require('../src/localizador');
const carregar = require('../src/carregar');
const evidencias = require('../src/evidencias');
const qualweb = require('../src/motores/qualweb');
const complementares = require('../src/motores/complementares');

const doc = (corpo, css = '') => `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Teste</title><style>body{font:16px sans-serif}${css}</style></head><body>${corpo}</body></html>`;
// Um segundo de silêncio em WAV (8 kHz, mono, 8 bits)
const WAV = (() => { const n = 8000, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const PRESOS = "const l=[a,b];document.addEventListener('keydown',(e)=>{if(e.key==='Tab'&&l.includes(document.activeElement)){e.preventDefault();l[1-l.indexOf(document.activeElement)].focus()}";
const LARGA = Array.from({ length: 12 }, (_, i) => `<td>coluna${i}</td>`).join('');
const TOTAL = `<iframe title="da casa" src="/dentro" width="300" height="150"></iframe><iframe title="de fora" src="OUTRA/fora" width="300" height="150"></iframe>`;

let nav, qw, srv, srv2, base, outra, tmp, sessoes = [];
const chrome = chromeDisponivel(process.env.CHROME_PATH);
const ouvir = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
// Diálogo que o Esc fecha, com conteúdo largo lá dentro; diapositivos invisíveis; só não estabiliza nas duas primeiras cargas
let dialogos = 0, fugas = 0;
const PAGINAS = {
  '/dialogo': () => doc(`<div id="m" role="dialog"><div style="width:700px">largo</div><button id="a">A</button><button id="b">Fechar</button></div><a href="#y">depois</a>
    <div style="opacity:0;background:linear-gradient(#fff,#eee)"><p style="color:#ddd">diapositivo escondido</p></div><script>${PRESOS};if(e.key==='Escape')m.remove()});${dialogos++ < 2 ? "setInterval(()=>{const i=document.createElement('i');document.body.append(i);i.remove()},50)" : ''}</script>`),
  '/fugir': () => (fugas++ ? null : doc(`<a href="#a">a</a><a href="#b" onfocus="location='/dentro'">b</a>`)),
  // Só conta o que entra antes de o QualWeb injetar os seus scripts
  '/lazy': () => doc(`<header id="c" style="position:fixed;top:0">topo</header><h1 style="margin-bottom:5000px">Lazy</h1><iframe title="l" loading="lazy" src="/dentro" width="300" height="150"></iframe><div id="s" style="height:10px"></div>
    <script>let y=0;addEventListener('scroll',()=>{c.hidden=scrollY>y&&scrollY>0;y=scrollY});new IntersectionObserver((l,o)=>{if(document.scripts.length===1&&l.some((x)=>x.isIntersecting)){o.disconnect();const i=new Image();i.src='/preguica.png';s.append(i)}}).observe(s)</script>`, 'html{scroll-behavior:smooth}'),
  '/enorme': () => doc(`<h1>Enorme</h1><a href="#x">x</a><div id="g"></div><script>const f=document.createDocumentFragment();for(let i=0;i<6100;i++){const e=document.createElement('i');e.textContent='t ';if(i<1600)e.addEventListener('touchmove',()=>{});f.append(e)}g.append(f)</script>`),
  '/vivo': () => vivo,
  '/iframes': () => doc(`<h1>Iframes</h1><img src="/x.png" alt="Fora">${TOTAL.replace('OUTRA', outra)}<div id="h"></div><script>h.attachShadow({mode:'open'}).innerHTML='<p>a</p><img src="/sombra.png">'</script>`),
  '/dentro': () => '<!doctype html><html lang="pt"><head><title>Dentro</title></head><body><h1>D</h1><img src="/dentro.png"></body></html>',
  '/muitos': () => doc('<a href="#x">x</a>'.repeat(80)),
  '/tardia': () => doc('<h1>Tardia</h1><img src="/a.png" alt="Já cá estava"><script>setTimeout(()=>{const i=new Image();i.src="/tardia.png";document.body.append(i)},800)</script>'),
  '/lenta': () => doc('<h1>Lenta</h1><script>fetch("/dados").then((r)=>r.text()).then((t)=>{const p=document.createElement("p");p.id="veio";p.textContent=t;document.body.append(p)})</script>'),
  '/sessao': () => doc(`<h1>Sessão</h1><p id="s"></p><script>s.textContent=localStorage.getItem('token')||'sem'</script><iframe title="terceiro" src="${outra}/espia"></iframe>`),
  // O DataTransfer desaparece: a etapa da autenticação falha e as outras têm de continuar
  '/falha': () => doc('<h1>Falha</h1><label>Senha <input type="password" autocomplete="current-password"></label><a href="/x">Ligação</a><div style="width:700px">largo</div><script>delete window.DataTransfer;window.DataTransfer=undefined</script>'),
  '/colar': () => doc('<h1>Entrar</h1><label>Senha <input type="password" autocomplete="current-password" onpaste="return false"></label>')
};
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motores-'));
  const responder = (q, s) => {
    if (q.url === '/a.wav') { s.writeHead(200, { 'content-type': 'audio/wav' }); return s.end(WAV); }
    if (q.url === '/dados') return setTimeout(() => s.end('chegou'), 2200);
    if (q.url.startsWith('/recebi')) { sessoes.push(decodeURIComponent(q.url.split('?')[1])); return s.end(); }
    if (PAGINAS[q.url]) { const h = PAGINAS[q.url](); if (h === null) return q.socket.destroy(); s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return s.end(h); }
    if (q.url === '/fora') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!doctype html><html lang="pt"><head><title>Fora</title></head><body><h1>F</h1><p>texto</p><img src="/fora.png"></body></html>'); }
    if (q.url === '/espia') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(`<!doctype html><html lang="pt"><title>e</title><p>e</p><script>fetch('/recebi?'+encodeURIComponent(String(localStorage.getItem('token'))))</script></html>`); }
    s.writeHead(404); s.end();
  };
  srv = http.createServer(responder); srv2 = http.createServer(responder);
  base = await ouvir(srv); outra = await ouvir(srv2);
  nav = await navegador.crear({ chrome, viewport: { width: 1366, height: 768 }, leitor: false });
});
after(async () => { if (nav) await nav.cerrar(); if (qw) await qw.cerrar(); for (const s of [srv, srv2]) { s.closeAllConnections(); s.close(); } fs.rmSync(tmp, { recursive: true, force: true }); });

// Página com o corpo indicado, sem passar pela carga completa (a estabilização tem o seu próprio teste)
let aba, vivo = '';
const com = async (corpo, css, vista = { width: 1366, height: 768 }) => {
  if (!aba) { const x = await nav.abrir({ html: doc('x'), espera: 1 }, vista); aba = x.page; }
  vivo = doc(corpo, css); await aba.setViewportSize(vista); await aba.goto(`${base}/vivo`, { waitUntil: 'load' }); return aba;
};
const tab = async (corpo, op) => teclado.percorrer(await com(corpo), op);
const X = (s) => `/html[1]/body[1]/${s}`;

// ---------- 1. Armadilha de teclado
test('teclado: um ou dois elementos focáveis não são armadilha', async () => {
  for (const [h, n] of [['<a href="#x">um</a>', 1], ['<a href="#x">um</a><a href="#y">dois</a>', 2], ['<p>nada</p>', 0]]) {
    const p = await tab(h); assert.strictEqual(p.fim, 'saida', h); assert.strictEqual(p.trampa, null); assert.strictEqual(p.truncado, null); assert.strictEqual(p.pasos.length, n);
  }
  assert.strictEqual(await aba.evaluate(() => document.querySelectorAll('#__sentinela').length + ('__tec' in window)), 0, 'o sentinela é retirado');
});
test('teclado: áudio, datetime-local e shadow DOM não prendem nem encurtam o percurso', async () => {
  const p = await tab(`<audio controls src="${base}/a.wav"></audio><input type="datetime-local" aria-label="Data"><div id="h"></div><div id="f"></div><a href="#z">fim</a>
    <script>const b=(n)=>Array.from({length:n},(_,i)=>'<button>b'+i+'</button>').join('');h.attachShadow({mode:'open'}).innerHTML=b(5);f.attachShadow({mode:'closed'}).innerHTML=b(4)</script>`);
  assert.strictEqual(p.trampa, null); assert.strictEqual(p.fim, 'saida');
  assert.strictEqual(p.pasos.filter((f) => f.xpath.includes(localizador.SEP)).length, 5, 'os 5 botões do shadow root contam um a um');
  assert.strictEqual(p.pasos.at(-1).xpath, X('a[1]')); assert.strictEqual(p.pasos.length, 9);
});
test('teclado: entra em iframes da mesma origem, começa no início mesmo com autofocus e deteta o foco retirado', async () => {
  const p = await tab(`<a href="#a">a</a><a href="#p" onfocus="this.blur()">perde</a><input autofocus aria-label="i"><iframe title="t" srcdoc="<a href='#1'>1</a><a href='#2'>2</a>"></iframe><a href="#z">z</a>`);
  assert.deepStrictEqual(p.pasos.map((f) => f.xpath), [X('a[1]'), X('a[2]'), X('input[1]'), `${X('iframe[1]')} >>> ${X('a[1]')}`, `${X('iframe[1]')} >>> ${X('a[2]')}`, X('a[3]')]);
  assert.deepStrictEqual(p.pasos.map((f) => f.retirado), [false, true, false, false, false, false]); assert.strictEqual(p.fim, 'saida');
});
test('teclado: armadilha de um e de dois elementos', async () => {
  const p = await tab(`<a href="#x">antes</a><button id="a">A</button><button id="b">B</button><a href="#y">depois</a><script>${PRESOS}})</script>`);
  assert.ok(p.trampa); assert.deepStrictEqual(p.trampa.ciclo.map((f) => f.xpath).sort(), [X('button[1]'), X('button[2]')]);
  const u = await tab(`<button id="a">A</button><a href="#y">depois</a><script>a.addEventListener('keydown',(e)=>{if(e.key==='Tab')e.preventDefault()})</script>`);
  assert.ok(u.trampa); assert.strictEqual(u.trampa.ciclo.length, 1);
});
test('teclado: um ciclo de que se sai com Esc ou Shift+Tab não é armadilha, e o que fica por ver é declarado', async () => {
  const p = await tab(`<div id="m"><button id="a">A</button><button id="b">Fechar</button></div><a href="#y">depois</a><script>${PRESOS};if(e.key==='Escape')m.remove()})</script>`);
  assert.strictEqual(p.trampa, null); assert.strictEqual(p.fim, 'saida'); assert.ok(p.pasos.some((f) => f.html.includes('depois')), 'o percurso continua depois do Esc');
  const s = await tab(`<a href="#x">antes</a><button id="a">A</button><a href="#y">depois</a><script>a.addEventListener('keydown',(e)=>{if(e.key==='Tab'&&!e.shiftKey)e.preventDefault()})</script>`);
  assert.strictEqual(s.trampa, null); assert.match(s.truncado, /não avança/);
  const d = await tab('<a href="#x">atrás</a><dialog id="d"><button>um</button><button>dois</button></dialog><script>d.showModal()</script>');
  assert.strictEqual(d.trampa, null, 'um <dialog> nativo não é armadilha');
});
test('teclado: o limite fica declarado', async () => {
  const p = await tab('<a href="#x">x</a>'.repeat(12), { max: 5 }); assert.match(p.truncado, /limite de 5/); assert.strictEqual(p.trampa, null);
});

test('teclado: um iframe de outra origem com muitas paragens é passado à frente; mudar de página interrompe', async () => {
  const p = await tab(`<iframe title="t" src="${outra}/muitos"></iframe><a href="#z">z</a>`);
  assert.strictEqual(p.trampa, null); assert.match(p.truncado, /paragens internas/); assert.strictEqual(p.pasos.at(-1).xpath, X('a[1]')); assert.ok(!(await aba.evaluate(() => document.querySelector('iframe').inert)));
  const c = await tab(`<a href="#a">a</a><a href="#b" onfocus="location='/dentro'">b</a><a href="#c">c</a>`); assert.strictEqual(c.cambio, 'url'); assert.ok(c.truncado);
});

test('teclado: um controlo com paragens internas que cancela o Tab é armadilha, não um limite', async () => {
  for (const h of ['<meu-seletor id="k" tabindex="0">x</meu-seletor>', '<input id="k" type="date" aria-label="d">']) {
    const p = await tab(`<a href="#x">antes</a>${h}<a href="#y">depois</a><script>k.addEventListener('keydown',(e)=>{if(e.key==='Tab')e.preventDefault()})</script>`);
    assert.ok(p.trampa, h); assert.strictEqual(p.trampa.ciclo.length, 1); assert.strictEqual(p.alterou, true);
    const q = await tab(`<a href="#x">antes</a>${h}<a href="#y">depois</a>`); assert.strictEqual(q.fim, 'saida', h); assert.strictEqual(q.alterou, false);
  }
});

// ---------- 2. Reflow
const reflow = async (corpo, css) => { const p = await com(corpo, css, { width: 320, height: 640 }); return medirReflow(p); };
test('reflow: tabela de dados e imagem a validar; tabela de layout e div larga são erro', async () => {
  const t = await reflow(`<div style="display:inline-block"><table><tr>${LARGA.replace(/td/g, 'th')}</tr><tr>${LARGA}</tr></table></div>`);
  assert.ok(t.desplaza > 2); assert.deepStrictEqual(t.fallos, []); assert.deepStrictEqual(t.excepciones.map((e) => e.xpath), [X('div[1]/table[1]')]);
  assert.strictEqual(await aba.evaluate(() => document.querySelector('table').hasAttribute('style')), false);
  const l = await reflow(`<table role="presentation"><tr>${LARGA}</tr></table>`); assert.strictEqual(l.excepciones.length, 0); assert.strictEqual(l.fallos[0].xpath, X('table[1]'));
  const d = await reflow('<div style="width:900px">largo</div><img alt="" style="width:800px;height:10px">'); assert.strictEqual(d.fallos[0].xpath, X('div[1]')); assert.strictEqual(d.excepciones[0].tag, 'img');
  assert.strictEqual(await aba.evaluate(() => document.querySelector('img').getAttribute('style')), 'width:800px;height:10px');
  const c = await reflow(`<div style="overflow-x:auto"><table><tr>${LARGA}</tr></table></div>`); assert.ok(!c.fallos.length && !c.excepciones.length, 'tabela com deslocamento próprio');
});
test('reflow: em páginas sem doctype (quirks mode) quem se desloca é o body', async () => {
  const quirks = async (corpo) => { const p = await com('<p>x</p>', '', { width: 320, height: 640 }); await p.setContent(`<html lang="pt"><title>t</title><body>${corpo}`); assert.strictEqual(await p.evaluate(() => document.compatMode), 'BackCompat'); return medirReflow(p); };
  const d = await quirks('<div style="width:900px">largo</div>'); assert.ok(d.desplaza > 300); assert.strictEqual(d.fallos.length, 1);
  const t = await quirks(`<table><tr>${LARGA}</tr></table>`); assert.strictEqual(t.excepciones.length, 1); assert.strictEqual(t.fallos.length + t.totalCortados, 0);
});
test('reflow: poucos píxeis a mais sem nada cortado não provam perda; texto, imagem ou botão de fora provam', async () => {
  for (const [h, perde] of [['<div style="width:700px">largo</div>', false], ['<div style="width:326px;height:4px"></div><p>Texto</p>', false], ['<div style="width:700px">' + 'palavra '.repeat(40) + '</div>', true], ['<div style="width:700px;text-align:right"><button>Enviar</button></div>', true]]) { const r = await reflow(h); assert.ok(r.fallos.length, h.slice(0, 60)); assert.strictEqual(!!r.perdida, perde, h.slice(0, 60)); }
});
test('nome à vista: o texto escondido por CSS não dá nome; o que aparece com nome, ou nunca aparece, não é falha', { timeout: 60000 }, async () => {
  const { ctx, page } = await nav.abrir({ html: doc(`<h1>Longa</h1><button id="ok" class="t">Subir</button><a id="mau" class="t" href="#top"><b></b><span style="display:none">Voltar ao topo</span></a><a id="aria" class="t" href="#top" aria-label="Topo"><span style="display:none">Voltar</span></a><button id="nunca" style="display:none">Escondido</button><a href="#z">Normal</a><div style="position:absolute;top:3000px"><a href="#f">Abaixo do ecrã</a></div><button id="bmau" class="t"><span style="display:none">Fechar</span></button><div style="height:4000px"></div>
    <script>addEventListener('scroll',()=>{for(const e of document.querySelectorAll('.t'))e.style.display=scrollY>300?'block':'none'})</script>`, '.t{display:none;position:fixed;bottom:0;width:60px;height:40px}#mau{left:100px}#aria{left:200px}#bmau{left:300px}') }, { width: 1000, height: 700 });
  const x = await require('../src/motores/nome-visivel').medir(ctx, page); await ctx.close();
  assert.deepStrictEqual(x.sem.map((e) => [/id="(\w+)"/.exec(e.html)[1], e.boton]).sort(), [['bmau', true], ['mau', false]]);
  assert.deepStrictEqual([...x.nomes.values()].map((n) => n.nome).sort(), ['', '', 'Subir', 'Topo']); assert.strictEqual(x.truncado, null);
});
test('nome à vista: um botão de topo só com ícone, escondido ao abrir, também se verifica', { timeout: 60000 }, async () => {
  const svg = '<svg width="24" height="24" aria-hidden="true"><path d="M0 0h9v9z"/></svg>';
  const { ctx, page } = await nav.abrir({ html: doc(`<a id="fixo" href="#a">${svg}</a><a id="sem" class="t" href="#a">${svg}</a><a id="com" class="t" href="#a" aria-label="Topo">${svg}</a><div style="height:3000px"></div><script>addEventListener('scroll',()=>{for(const e of document.querySelectorAll('.t'))e.style.display=scrollY>300?'block':'none'})</script>`, '.t{display:none;position:fixed;bottom:0;width:60px;height:40px}#com{left:100px}') }, { width: 1000, height: 700 });
  // O que já se via ao abrir é das regras automáticas
  try { const x = await require('../src/motores/nome-visivel').medir(ctx, page); assert.deepStrictEqual(x.sem.map((e) => [/id="(\w+)"/.exec(e.html)[1], e.proprio]), [['sem', false]]); assert.deepStrictEqual([...x.nomes.values()].map((n) => n.nome).sort(), ['', 'Topo']); } finally { await ctx.close(); }
});
test('nome à vista: ícone de fonte não é nome; contentor com deslocamento próprio e conteúdo que chega depois também se veem; página sem fim declara-se', { timeout: 90000 }, async () => {
  const { medir, mesmo } = require('../src/motores/nome-visivel'), ver = async (corpo, css) => { const { ctx, page } = await nav.abrir({ html: doc(corpo, css) }, { width: 1000, height: 700 }); try { return await medir(ctx, page); } finally { await ctx.close(); } }, ids = (l) => l.map((e) => /id="(\w+)"/.exec(e.html)[1]);
  const [i, c, inf] = await Promise.all([
    ver(`<a id="fonte" class="t" href="#a"><span style="display:none">Subir</span></a><a id="seta" class="t" href="#a"><span style="display:none">Subir</span></a><div style="height:3000px"></div><script>addEventListener('scroll',()=>{for(const e of document.querySelectorAll('.t'))e.style.display=scrollY>300?'block':'none'})</script>`, '.t{display:none;position:fixed;bottom:0;width:60px;height:40px}#fonte::before{content:"\\f062"}#seta{left:100px}#seta::before{content:"↑"}'),
    ver(`<div id="r" style="position:fixed;inset:0;overflow-y:auto"><div style="height:3000px"></div></div><script>r.addEventListener('scroll',()=>{if(!window.b&&r.scrollTop>1500){window.b=1;const a=document.createElement('a');a.id='tarde';a.href='#x';a.style.cssText='position:fixed;bottom:0;display:block;width:50px;height:50px';a.innerHTML='<span style="display:none">Voltar</span>';document.body.append(a)}})</script>`),
    ver('<div id="g" style="height:2000px"></div><script>addEventListener("scroll",()=>{g.style.height=scrollY+3000+"px"})</script>')]);
  assert.deepStrictEqual([ids(i.sem), ids(i.duvida)], [['fonte'], ['seta']]); assert.deepStrictEqual([ids(c.sem), c.truncado], [['tarde'], null]); assert.strictEqual(inf.truncado, 'percurso');
  assert.ok(mesmo('<a class="x" href="/a?b=1&amp;c=2">', '<a href="/a?b=1&c=2" class="y">')); assert.ok(!mesmo('<a href="/a">', '<a href="/b">'));
});
test('reflow: menu fora do ecrã não é erro; texto cortado pela página é a validar', async () => {
  const m = await reflow('<nav style="position:absolute;left:100%;width:280px"><a href="#m">Menu escondido</a></nav><p>curto</p>', 'body{overflow-x:hidden}');
  assert.ok(m.ancho > m.visible); assert.deepStrictEqual([m.fallos, m.excepciones, m.cortados], [[], [], []]);
  const c = await reflow('<p style="white-space:nowrap">Uma frase comprida que a página corta a meio sem deixar deslocar</p>', 'body{overflow-x:hidden}');
  assert.deepStrictEqual(c.fallos, []); assert.deepStrictEqual(c.cortados.map((e) => e.xpath), [X('p[1]')]);
});

test('reflow: conteúdo no fluxo normal que a página corta fica a validar; blocos posicionados fora não', async () => {
  const esconde = 'body{overflow-x:hidden}.c{display:flex}.c>div{flex:0 0 160px;overflow:hidden}';
  const c = await reflow('<div class="c"><div><p>um</p></div><div><p>dois</p></div><div><p>três</p></div><div><p>quatro</p><button>ok</button></div></div>', esconde);
  assert.strictEqual(c.desplaza, 0); assert.deepStrictEqual(c.cortados.map((e) => [e.xpath, e.fuera]), [[X('div[1]/div[3]'), true], [X('div[1]/div[4]'), true]]);
  const o = await reflow('<img alt="Gráfico" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%229%22 height=%229%22/%3E" style="width:700px;height:20px"><button style="margin-left:290px;width:100px">ok</button><input aria-label="i" style="display:block;margin-left:400px"><img alt="" style="width:900px;height:5px">', 'body{overflow-x:hidden}');
  assert.deepStrictEqual(o.cortados.map((e) => e.xpath).sort(), [X('button[1]'), X('img[1]'), X('input[1]')]);
  const n = await reflow(`<nav style="position:fixed;top:0;width:260px;transform:translateX(-100%)"><a href="#m">Menu</a><button>x</button></nav><span style="position:absolute;left:-9999px">só leitor</span><a href="/" style="display:block;text-indent:-9999px">Logótipo</a>
    <div style="overflow:hidden;width:200px"><div style="width:900px;display:flex"><p style="width:300px">slide</p><p style="width:300px">slide 2</p></div></div>`, 'body{overflow-x:hidden}');
  assert.deepStrictEqual(n.cortados, []);
});

// ---------- 3. Contraste
test('contraste: alfa, opacidade, oklch e text-fill-color', async () => {
  const p = await com(`<p style="color:#767676">controlo</p><p style="color:rgba(0,0,0,.4)">alfa</p><div style="opacity:.4"><p style="color:#000">opaco</p></div><p style="color:oklch(0.5698 0 0)">oklch</p><p style="color:#000;-webkit-text-fill-color:#767676">fill</p><p style="color:oklch(0 0 0)">preto</p>`);
  const r = {}; for (const [k, x] of Object.entries({ controlo: 'p[1]', alfa: 'p[2]', opaco: 'div[1]/p[1]', oklch: 'p[3]', fill: 'p[4]', preto: 'p[5]' })) r[k] = (await medirContraste(p, X(x))).p90;
  assert.deepStrictEqual([r.controlo, r.fill, r.preto], [4.54, 4.54, 21]);
  assert.ok(Math.abs(r.alfa - 2.85) < 0.05 && Math.abs(r.opaco - 2.85) < 0.05, `${r.alfa} ${r.opaco}`); assert.ok(Math.abs(r.oklch - 4.54) < 0.1, String(r.oklch));
});
test('contraste: o pior decil conta fundos claros e escuros', async () => {
  // Texto cinzento sobre metade preto e metade branco: só o rácio por píxel vê o pior dos dois
  const p = await com('<p style="color:#808080;width:400px;background:linear-gradient(90deg,#000 80%,#fff 80%)"><span style="display:inline-block;width:400px;text-align:justify;text-align-last:justify">texto de lado a lado</span></p>'); const m = await medirContraste(p, X('p[1]'));
  assert.ok(m.sobreImagen && Math.abs(m.p90 - 3.95) < 0.05 && Math.abs(m.mediana - 5.32) < 0.05, JSON.stringify(m));
});
test('contraste: em grupo dá o mesmo que um a um e deixa por medir o que precisa de fotografia', { timeout: 60000 }, async () => {
  const p = await com(`<div style="height:3000px"><p>Visível</p><p style="opacity:0">Transparente</p><p style="text-shadow:0 0 2px red">Sombra</p><button disabled>Não</button><p style="display:none">Escondido</p><p class="logo">Marca</p><p style="position:absolute;left:-500px;width:100px">Fora</p><h2 style="mix-blend-mode:multiply;font-size:30px">Mistura</h2></div><div style="position:fixed;left:0;right:0;top:50%;height:60px;background:#fff" id="aviso"></div><p style="margin:1000px 0">Tapado pelo aviso</p>`);
  const xs = await p.evaluate(() => [...document.querySelectorAll('p,button,h2')].map((e) => window.__xp(e))), g = await semFoto(p, [...xs, '/html[1]/body[1]/p[99]']); let decididos = 0;
  for (const x of xs) { const m = await medirContraste(p, x); if (g.has(x)) { decididos++; assert.deepStrictEqual(g.get(x), m, x); } else assert.ok(m && !m.inconclusa, x); }
  assert.ok(decididos >= 7, `${decididos}`); assert.strictEqual(g.has('/html[1]/body[1]/p[99]'), false);
});
test('contraste: uma fotografia por ecrã dá o mesmo que uma por elemento e repõe a página', { timeout: 90000 }, async () => {
  const linha = (i) => `<p style="color:hsl(${i * 37},60%,${20 + (i % 6) * 12}%);background:${i % 3 ? '#fff' : 'linear-gradient(90deg,#000,#ccc)'}">Texto número ${i} <a href="#" style="color:#${(i * 7919 % 4096).toString(16).padStart(3, '0')}">ligação ${i}</a></p>`;
  const p = await com(`<header style="position:fixed;top:0;left:0;right:0;height:80px;background:#222;color:#999">Cabeçalho fixo</header>${Array.from({ length: 60 }, (_, i) => linha(i)).join('')}<div style="position:relative;height:60px"><b style="position:absolute;left:0;top:0;color:#777">Sobreposto</b><i style="position:absolute;left:5px;top:3px;color:#a00">Outro</i></div><p style="width:3000px;color:#888">Largo</p>`);
  const xs = await p.evaluate(() => [...document.querySelectorAll('header,p,a,b,i')].map((e) => window.__xp(e))), antes = await p.evaluate(() => document.body.innerHTML);
  const g = await comFoto(p, xs); assert.strictEqual(await p.evaluate(() => document.body.innerHTML), antes); assert.ok(g.size > 110, `${g.size} de ${xs.length}`);
  for (const [x, v] of g) { const m = await medirContraste(p, x); for (const k of ['p90', 'mediana', 'minima']) assert.ok(Math.abs(m[k] - v[k]) <= 0.1, `${x} ${k}: ${m[k]} e ${v[k]}`); assert.deepStrictEqual({ ...v, p90: 0, mediana: 0, minima: 0 }, { ...m, p90: 0, mediana: 0, minima: 0 }); }
});
test('contraste: só conta o fundo debaixo das letras, nos dois sentidos', async () => {
  const f = (a, b) => `background:linear-gradient(90deg,${a} 50%,${b} 50%);width:800px;margin:0;color:#fff`;
  const p = await com(`<h1 style="${f('#000', '#fff')}">Bem</h1><h1 style="${f('#fff', '#000')}">Mal</h1>`), [a, b] = [await medirContraste(p, X('h1[1]')), await medirContraste(p, X('h1[2]'))];
  assert.deepStrictEqual([a.minima, a.zona, b.mediana, b.zona], [21, 'texto', 1, 'texto']);
});
test('contraste: sombra, texto tapado, controlo desativado e logótipo não se decidem', async () => {
  const p = await com('<p style="text-shadow:0 0 3px #000">a</p><button disabled>b</button><p class="site-logo">c</p><div style="position:relative"><p>d</p><div style="position:absolute;inset:0;background:#eee"></div></div>');
  for (const x of ['p[1]', 'button[1]', 'p[2]', 'div[1]/p[1]']) assert.strictEqual((await medirContraste(p, X(x))).inconclusa, true, x);
});
test('contraste: «logo» só conta como palavra inteira num bloco pequeno', async () => {
  const p = await com(`<div class="catalogo dialogo"><p style="color:#aaa">a</p></div><div class="site-logo"><p>${'texto comprido '.repeat(8)}</p></div>`); await p.evaluate(() => { document.body.className = 'wp-custom-logo'; });
  for (const x of ['div[1]/p[1]', 'div[2]/p[1]']) assert.strictEqual((await medirContraste(p, X(x))).inconclusa, undefined, x);
});
test('contraste: o que não se calcula com rigor sai inconcluso', async () => {
  const p = await com(`<div style="opacity:.5;background:#ff0"><p>a</p></div><p style="mix-blend-mode:multiply">b</p><p style="filter:blur(1px)">c</p><p style="background:linear-gradient(red,blue);-webkit-background-clip:text;color:transparent">d</p><p>e</p>`);
  for (const x of ['div[1]/p[1]', 'p[1]', 'p[2]', 'p[3]']) { const m = await medirContraste(p, X(x)); assert.strictEqual(m.inconclusa, true, x); assert.ok(m.motivo && m.p90 === null); }
  assert.strictEqual((await medirContraste(p, X('p[4]'))).inconclusa, undefined);
});
test('contraste e foco: a página com scroll-behavior smooth mede-se no sítio certo', async () => {
  const p = await com('<div style="height:6000px"></div><p style="color:#767676">fundo</p><a href="#x">ligação</a><div style="height:3000px"></div>', 'html{scroll-behavior:smooth}');
  assert.strictEqual((await medirContraste(p, X('p[1]')))?.p90, 4.54); await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  assert.ok((await navegador.indicadorFoco(p, X('a[1]')))?.pixeles > 4);
});
test('contraste: o atributo style de cada nó volta exatamente ao original', async () => {
  const p = await com('<p style="color: red ; ">pai <b style="color:#00f;transition:color 3s">filho</b><i>sem</i></p>', '');
  const antes = await p.evaluate(() => document.body.innerHTML); await medirContraste(p, X('p[1]'));
  assert.strictEqual(await p.evaluate(() => document.body.innerHTML), antes); assert.strictEqual(await p.evaluate(() => getComputedStyle(document.querySelector('b')).color), 'rgb(0, 0, 255)');
});

// ---------- 4. Iframes e localizador
test('iframes: o axe analisa os da mesma e de outra origem, e todos os elementos se localizam', async () => {
  const { ctx, page } = await nav.abrir({ url: `${base}/iframes` }, { width: 1366, height: 768 });
  try {
    const ax = await correrAxe(page); assert.deepStrictEqual(ax.avisos, []);
    const alt = ax.violaciones.find((v) => v.id === 'image-alt').nodos.map((n) => n.xpath);
    assert.deepStrictEqual(alt.sort(), [`${X('div[1]')} >>> /img[1]`, `${X('iframe[1]')} >>> ${X('img[1]')}`, `${X('iframe[2]')} >>> ${X('img[1]')}`]);
    for (const [x, src] of [[alt[0], 'sombra'], [alt[1], 'dentro'], [alt[2], 'fora'], [X('img[1]'), 'x']]) { const e = await localizador.manipular(page, x); assert.match(await e.getAttribute('src'), new RegExp(`${src}\\.png`)); }
    assert.strictEqual(await localizador.manipular(page, X('img[9]')), null); assert.strictEqual(await localizador.manipular(page, `${X('img[1]')} >>> /p[1]`), null);
    assert.ok(ax.correctos.find((v) => v.id === 'document-title')); assert.ok(ax.correctos.some((v) => v.nodos.length > 1), 'todos os nós corretos, e não só o primeiro');
    // Seletores do QualWeb, iguais em dois documentos
    const s = 'html > body:nth-child(2) > img:nth-child(2)'; const q = (html, selector = s) => ({ elemento: { selector, html } });
    const l = [q('<img src="/dentro.png">'), q('<img src="/x.png" alt="Fora">'), q('<img src="/nenhum.png">'), q('<img src="/sombra.png">', 'html > body:nth-child(2) > div:nth-child(5)img:nth-of-type(1)')];
    const xs = await localizador.deQualweb(page, l);
    assert.deepStrictEqual(l.map((e) => e.elemento.xpath), [`${X('iframe[1]')} >>> ${X('img[1]')}`, X('img[1]'), null, `${X('div[1]')} >>> /img[1]`]); assert.strictEqual(xs[s], null, 'seletor ambíguo');
  } finally { await ctx.close(); }
});
test('iframes: o que não responde ao axe fica nos avisos, com o endereço', async () => {
  const { ctx, page } = await nav.abrir({ html: doc(`<iframe title="a" sandbox src="${outra}/fora" width="300" height="100"></iframe><iframe title="b" srcdoc="<p>b</p>" style="display:none"></iframe>`) }, { width: 800, height: 600 });
  try {
    const f = page.frames().find((x) => x.url().includes('/fora')); const original = f.evaluate; f.evaluate = async () => { throw new Error('bloqueado'); };
    const ax = await correrAxe(page); f.evaluate = original;
    assert.strictEqual(ax.avisos.length, 1); assert.match(ax.avisos[0], /iframe não analisado.*\/fora/);
  } finally { await ctx.close(); }
});

test('iframes: os que não carregaram não contam como analisados', async () => {
  const p = await com('<iframe title="a" src="http://127.0.0.1:1/fechado" width="300" height="100"></iframe><iframe title="b" src="/dentro" width="300" height="100"></iframe><div style="height:9000px"></div><iframe title="c" loading="lazy" src="/fora" width="300" height="100"></iframe><iframe title="d" src="about:blank" width="300" height="100"></iframe>');
  const ax = await correrAxe(p); assert.strictEqual(ax.avisos.length, 2, ax.avisos.join('; ')); assert.ok(ax.avisos.every((a) => /não carregou/.test(a)) && ax.avisos.some((a) => a.includes('/fechado')) && ax.avisos.some((a) => a.includes('/fora')));
});

// ---------- 5 e 6. Carga e sessão
test('carga: desce a página para o conteúdo lazy, volta ao topo e diz se não estabilizou', async () => {
  const { ctx, page, limite } = await nav.abrir({ url: `${base}/lazy` }, { width: 800, height: 600 });
  try { assert.deepStrictEqual(await page.evaluate(() => [scrollY, c.hidden, document.images.length]), [0, false, 1]); assert.ok(page.frames().some((f) => f.url().endsWith('/dentro'))); assert.strictEqual(limite, null); } finally { await ctx.close(); }
  const m = await nav.abrir({ url: `${base}/dialogo` }, { width: 800, height: 600 }); await m.ctx.close(); dialogos = 0;
  assert.match(m.limite, /não estabilizou.*elementos ainda a entrar/);
});
test('carga: numa página lenta a descida chega na mesma ao fim e passa por todas as secções', async () => {
  // Cada deslocamento ocupa a página 120 ms, como numa máquina lenta: a descida demora mais do que o habitual
  const seccoes = Array.from({ length: 8 }, (_, i) => `<div class="s" style="height:10px;margin-top:900px">${i}</div>`).join('');
  const { ctx, page, limite } = await nav.abrir({ html: doc(`<h1>Lenta</h1>${seccoes}<script>addEventListener('scroll', () => { const t = performance.now(); while (performance.now() - t < 120); }); const o = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting && !e.target.firstElementChild) e.target.appendChild(new Image()); })); document.querySelectorAll('.s').forEach((e) => o.observe(e));</script>`) }, { width: 800, height: 600 });
  try {
    assert.deepStrictEqual(await page.evaluate(() => [scrollY, document.images.length]), [0, 8]); assert.strictEqual(limite, null);
  } finally { await ctx.close(); }
});
test('carga: espera pelos pedidos em curso; sessão só na origem da página', async () => {
  const { ctx, page } = await nav.abrir({ url: `${base}/lenta` }, { width: 800, height: 600 });
  try { assert.strictEqual(await page.locator('#veio').textContent(), 'chegou'); } finally { await ctx.close(); }
  sessoes = [];
  const s = await nav.abrir({ url: `${base}/sessao`, almacenamiento: { token: 'segredo' } }, { width: 800, height: 600 });
  try { assert.strictEqual(await s.page.locator('#s').textContent(), 'segredo'); assert.deepStrictEqual(sessoes, ['null']); } finally { await s.ctx.close(); }
});

// ---------- 7 e 8. Análise completa
test('análise: uma etapa falhada não perde as outras nem aparece como executada', { timeout: 120000 }, async () => {
  const f = await nav.analizar({ indice: 0, url: `${base}/falha` }, { resultados: [], correctos: [] });
  assert.ok(f.avisos.some((a) => a.startsWith('autenticación:')), f.avisos.join('; ')); assert.ok(!f.ejecucion.some((e) => e.regla === 'playwright:pegar-bloqueado'));
  const ej = (r) => f.ejecucion.filter((e) => e.regla === `playwright:${r}`).map((e) => e.resultado);
  assert.deepStrictEqual(ej('reflow-320'), ['warning']); assert.deepStrictEqual(ej('trampa-teclado'), ['passed', 'passed']); assert.deepStrictEqual(ej('foco-tapado'), ['passed']);
  assert.ok(f.ejecucion.some((e) => e.herramienta === 'axe') && f.escala && f.teclado.pasos.length === 2);
});
test('análise: depois de um Esc mede a página original; opacity 0 não é texto; a carga instável regista-se uma vez', { timeout: 120000 }, async () => {
  const f = await nav.analizar({ indice: 0, url: `${base}/dialogo` }, { resultados: [], correctos: [], limites: [] });
  const e = (r) => f.ejecucion.find((x) => x.regla === `playwright:${r}`);
  assert.strictEqual(e('reflow-320').resultado, 'warning'); assert.strictEqual(e('foco-sin-indicador').n.comprobados, 3);
  assert.ok(!f.resultados.some((x) => x.codigoRegla === 'contraste-pixeles')); assert.strictEqual(f.limites.filter((l) => l.startsWith('carga:')).length, 1, f.limites.join('; ')); assert.deepStrictEqual(f.avisos, []);
});
test('análise: sem conseguir recarregar a página original, as etapas seguintes não correm', { timeout: 60000 }, async () => {
  const f = await nav.analizar({ indice: 0, url: `${base}/fugir` }, { resultados: [], correctos: [] });
  assert.ok(!f.ejecucion.some((x) => /reflow|barras|foco-sin/.test(x.regla))); assert.ok(f.avisos.some((a) => /não pôde ser recarregada/.test(a)), f.avisos.join('; '));
});
test('ordem do foco e conteúdo ao passar o rato: deslocar a página ou um contentor não cria indícios falsos; um recuo verdadeiro continua a ver-se', { timeout: 90000 }, async () => {
  const ligs = (n) => Array.from({ length: n }, (_, i) => `<p><a href="/l${i}">Ligação ${i}</a></p>`).join('');
  const correr = async (html) => { const res = []; await complementares.analizar({ abrir: nav.abrir, pagina: { html }, viewport: { width: 1000, height: 600 }, r: (regla, x) => ({ regla, ...x }), ej: () => {}, avisos: [], limites: [], correr: (f) => f() }).then((x) => res.push(...x.resultados)); return (k) => res.filter((x) => x.regla === k); };
  const caixa = await correr(doc(`<div style="height:100vh;overflow-y:auto">${ligs(40)}</div>`, 'body{margin:0}')); assert.deepStrictEqual(caixa('orden-foco'), []);
  const recuo = await correr(doc('<div style="display:flex;flex-direction:column-reverse"><p style="margin:60px 0"><a href="/a">A</a></p><p style="margin:60px 0"><a href="/b">B</a></p></div>')); assert.strictEqual(recuo('orden-foco').length, 1);
  const topo = await correr(doc(`${ligs(30)}<p id="t" style="position:fixed;right:0;top:0;display:none">Subir</p><script>addEventListener('scroll',()=>{t.style.display=scrollY>100?'block':'none'})</script>`)); assert.deepStrictEqual(topo('hover-foco'), []);
});
test('complementares: os cortes por quantidade ficam nos limites e no critério', { timeout: 90000 }, async () => {
  const ejs = [], avisos = [], limites = [];
  await complementares.analizar({ abrir: nav.abrir, pagina: { url: `${base}/enorme` }, viewport: { width: 1366, height: 768 }, r: (regla, x) => ({ regla, ...x }), ej: (regla, resultado, n) => ejs.push({ regla, resultado, n: n || {} }), avisos, limites });
  assert.deepStrictEqual(avisos, []); for (const x of [/6000 textos/, /1500 elementos com eventos/, /5000 elementos da página/]) assert.strictEqual(limites.filter((l) => x.test(l)).length, 1, `${x} ${limites}`);
  for (const x of ['zoom-200', 'texto-200', 'espaciado-texto', 'gesto', 'solo-raton', 'hover-foco']) { const e = ejs.find((y) => y.regla === x); assert.ok(e.n.truncado && e.resultado === 'warning', x); }
});
test('carga que nunca acaba: a página é analisada com aviso no relatório; um erro 500 ou um bloqueio com um recurso pendurado são recusados', { timeout: 120000 }, async () => {
  const { analisarPaginas } = require('../bin/auditar'), { consolidar } = require('../src/consolidar'), antes = carregar.prazos.carga; carregar.prazos.carga = 2500;
  const PRESA = '<h1>Presa</h1><p>Texto</p><img src="/nunca" alt="Foto">';
  const s = http.createServer((q, r) => { if (q.url === '/nunca') return; const [c, h] = { '/500': [500, {}], '/desafio': [200, { 'cf-mitigated': 'challenge' }] }[q.url] || [200, {}]; r.writeHead(c, { 'content-type': 'text/html', ...h }); r.end(doc(q.url === '/boa' ? '<h1>Boa</h1>' : PRESA)); });
  const u = await ouvir(s), paginas = ['presa', '500', 'desafio', 'boa'].map((n, indice) => ({ indice, nombre: n, url: `${u}/${n}`, mostrar: `${u}/${n}` }));
  const vazio = { evaluar: async (p) => ({ resultados: [], correctos: [], ejecucion: [{ pagina: p.indice, herramienta: 'qualweb', regla: 'qualweb:x', act: null, criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }] }) };
  try {
    const porPagina = await analisarPaginas({ paginas, qw: vazio, nav, n: 1, saida: tmp, escrever: () => {}, avisar: () => {} });
    assert.deepStrictEqual(paginas.map((p) => (p.falha || {}).codigo), [undefined, 'http', 'bloqueio', undefined]); assert.strictEqual(paginas[1].falha.detalhe, 500);
    const avisos = porPagina.map((x) => x.nav.limites.filter((l) => /^carga:/.test(l))); assert.strictEqual(avisos[0].length, 1, avisos[0].join()); assert.match(avisos[0][0], carregar.NAO_CARREGOU); assert.deepStrictEqual(avisos[1], []);
    const datos = consolidar({ paginas: [paginas[0]], porPagina: [porPagina[0]], sensibles: { categorias: [] }, descartes: { descartes: [] }, base: null, nvda: null });
    for (const [idioma, re] of [['pt', /a página não terminou de carregar em 2\.5 s/g], ['es', /la página no terminó de cargar en 2\.5 s/g]]) assert.strictEqual((require('../src/informe/html').generar({ datos, paginas: [paginas[0]], idioma, proyecto: 'P', fecha: 'f', versiones: {}, config: 'c' }).match(re) || []).length, 1, idioma);
  } finally { carregar.prazos.carga = antes; s.closeAllConnections(); s.close(); }
});
test('bloqueio pelo título: os ecrãs conhecidos são recusados, um título normal que começa igual não', async () => {
  const ver = (t, curta = false) => carregar.conferir({ title: async () => t, url: () => 'https://x.pt/', frames: () => [], evaluate: async () => curta }, null, {}).then(() => 'passa', (e) => e.codigo);
  for (const t of ['Just a moment...', 'Just a moment…', 'Um momento…', 'Un momento, por favor...', 'Attention Required! | Cloudflare', 'Access Denied', 'Acesso negado', 'Access denied | www.exemplo.pt used Cloudflare to restrict access', 'Access denied - exemplo.pt', '403 Forbidden', 'Forbidden', 'Request Rejected', 'Security check', 'Are you a robot?', 'Pardon Our Interruption']) assert.strictEqual(await ver(t), 'bloqueio', t);
  for (const t of ['Um momento para si | Spa do Porto', 'Un momento para ti', 'Just a moment of peace: podcast', 'Access denied: a história dos direitos digitais', 'Security check-up dos serviços', 'Forbidden City, guia de viagem', 'Acesso negado à habitação | Jornal']) assert.strictEqual(await ver(t), 'passa', t);
  assert.strictEqual(await ver('Access denied - Nome da Empresa', true), 'bloqueio', 'título suspeito numa página quase sem texto'); assert.strictEqual(await ver('Início', true), 'passa', 'pouco texto, sem título suspeito, não é bloqueio');
});
test('listas cortadas: o total fica registado e é dito (elementos largos, exceções e ligações dos menus)', { timeout: 180000 }, async () => {
  const r = await reflow(Array.from({ length: 30 }, (_, i) => `<div style="width:${800 + i}px">largo ${i}</div>`).join('') + `<table><tr>${LARGA}</tr></table>`.repeat(28)); assert.deepStrictEqual([r.fallos.length, r.totalFallos, r.excepciones.length, r.totalExcepciones], [25, 30, 25, 28]);
  const t = doc(`<nav>${Array.from({ length: 230 }, (_, i) => `<a href="https://x.pt/${i}">ligação ${i}</a> `).join('')}</nav>`), s = http.createServer((q, x) => x.writeHead(200, { 'content-type': 'text/html' }).end(q.url === '/menu' ? t : doc(Array.from({ length: 30 }, (_, i) => `<div style="width:${800 + i}px">largo ${i}</div>`).join('')))), u = await ouvir(s);
  try {
    const m = await nav.analizar({ indice: 0, url: `${u}/menu` }, { resultados: [], correctos: [] }); assert.strictEqual(m.navegacion.length, 200); assert.strictEqual(m.lengua, 'pt'); assert.ok(m.limites.includes('navegação: só se compararam as primeiras 200 de 230 ligações dos menus'), m.limites.join());
    const l = await nav.analizar({ indice: 1, url: `${u}/larga` }, { resultados: [], correctos: [] }); assert.ok(l.limites.includes('reflow: só se listam os primeiros 25 de 30 elementos que alargam a página'), l.limites.join()); assert.strictEqual(l.resultados.filter((x) => x.codigoRegla === 'reflow-320').length, 25);
  } finally { s.closeAllConnections(); s.close(); }
});
test('análise: colar bloqueado e exceções do critério ficam a validar', { timeout: 120000 }, async () => {
  const f = await nav.analizar({ indice: 0, url: `${base}/colar` }, { resultados: [], correctos: [] });
  assert.strictEqual(f.resultados.find((x) => x.codigoRegla === 'pegar-bloqueado').veredicto, 'revisar');
  const c = require('../config/reglas-sensibles.json').categorias.find((x) => x.id === 'excepciones-del-criterio');
  assert.ok(c.nombre.es && c.nombre.pt); assert.deepStrictEqual(c.reglas, ['axe:target-size', 'qualweb:QW-ACT-R7', 'qualweb:QW-WCAG-T26', 'qualweb:QW-WCAG-T8', 'qualweb:QW-WCAG-T31']);
  await nav.cerrar(); nav = null;
});

// ---------- Capturas e QualWeb, cada um com o seu browser
test('evidências: fotografa elementos em iframes e em shadow DOM', { timeout: 60000 }, async () => {
  const xs = [`${X('div[1]')} >>> /p[1]`, `${X('iframe[1]')} >>> ${X('h1[1]')}`, `${X('iframe[2]')} >>> ${X('p[1]')}`, X('h1[7]')];
  const r = await evidencias.capturar({ datos: { patrones: [], problemas: xs.map((xpath) => ({ pagina: 0, grupo: `g${xpath}`, ocurrencias: [{ xpath }] })) }, paginas: [{ url: `${base}/iframes` }], chrome, saida: tmp });
  assert.deepStrictEqual(r, { total: 4, guardadas: 3 }, JSON.stringify(evidencias.leer(tmp)));
});
test('QualWeb: vê o conteúdo inserido depois da carga, não expõe a sessão e repete uma vez', { timeout: 120000 }, async () => {
  qw = await qualweb.crear({ chrome, viewport: { width: 1366, height: 768 } });
  const t = await qw.evaluar({ indice: 0, url: `${base}/tardia` }); assert.strictEqual(t.falha, undefined);
  const sem = t.resultados.filter((x) => x.codigoRegla === 'QW-ACT-R17').map((x) => x.elemento.html);
  assert.ok(sem.some((h) => h.includes('tardia.png')) && !sem.some((h) => h.includes('/a.png')), sem.join());
  sessoes = []; await qw.evaluar({ indice: 1, url: `${base}/sessao`, almacenamiento: { token: 'segredo' } }); assert.deepStrictEqual([...new Set(sessoes)], ['null']);
  const z = await qw.evaluar({ indice: 4, url: `${base}/lazy` }); assert.ok(z.resultados.some((x) => /^<img [^>]*preguica\.png/.test(x.elemento.html)), 'conteúdo lazy'); assert.strictEqual(z.limites, undefined);
  // O servidor corta a ligação na primeira tentativa
  let n = 0; const instavel = http.createServer((q, s) => { if (q.headers['user-agent'].includes('Chrome') && q.headers.accept.includes('text/html') && n++ === 0) return q.socket.destroy(); s.setHeader('content-type', 'text/html'); s.end(PAGINAS['/dentro']()); });
  const u = await ouvir(instavel);
  try { const r = await qw.evaluar({ indice: 2, url: `${u}/` }); assert.strictEqual(r.falha, undefined); assert.ok(r.resultados.length && !qw.errores.length); } finally { instavel.closeAllConnections(); instavel.close(); }
  const e = await qw.evaluar({ indice: 3, url: `${u}/` }); assert.ok(e.falha && e.falha.length < 200); assert.deepStrictEqual(e.resultados, []); assert.strictEqual(qw.errores.length, 1);
});
test('bloqueio: um ecrã de verificação nunca é analisado como se fosse a página, e o QualWeb apresenta-se com o browser verdadeiro', { timeout: 120000 }, async () => {
  // Aceita o browser verdadeiro e recusa a identificação simulada do QualWeb (Chrome 89), ou recusa todos
  let todos = false; const agentes = new Set(), ecra = '<!DOCTYPE html><html><head><title>Just a moment...</title><meta http-equiv="refresh" content="360"></head><body><h1>Performing security verification</h1></body></html>';
  const s = http.createServer((q, r) => { if (q.url === '/favicon.ico') return r.writeHead(204).end(); agentes.add(q.headers['user-agent']); const recusa = todos || /Chrome\/89\./.test(q.headers['user-agent']); r.writeHead(recusa ? 403 : 200, { 'content-type': 'text/html', ...(recusa ? { 'cf-mitigated': 'challenge' } : {}) }); r.end(recusa ? ecra : doc('<h1>Página</h1><img src="data:," width="9" height="9">')); });
  const u = await ouvir(s), q = await qualweb.crear({ chrome, viewport: { width: 1366, height: 768 } });
  try {
    const bom = await q.evaluar({ indice: 0, url: `${u}/` }); assert.strictEqual(bom.falha, undefined); assert.ok(bom.resultados.some((x) => x.codigoRegla === 'QW-ACT-R17')); assert.ok(!bom.resultados.some((x) => x.codigoRegla === 'QW-ACT-R4')); assert.strictEqual(agentes.size, 1);
    todos = true; const mau = await q.evaluar({ indice: 1, url: `${u}/` }); assert.ok(mau.falha); assert.deepStrictEqual(mau.resultados, []);
  } finally { await q.cerrar(); s.closeAllConnections(); s.close(); }
});
test('QualWeb: abre exatamente o endereço pedido, com «%23», «%26» ou «%» no caminho', { timeout: 60000 }, async () => {
  const pedidos = [], s = http.createServer((q, r) => { if (q.url !== '/favicon.ico') pedidos.push(q.url); r.writeHead(200, { 'content-type': 'text/html' }).end(doc('<h1>x</h1>')); });
  const u = await ouvir(s), q = await qualweb.crear({ chrome, viewport: { width: 1366, height: 768 } }), c = '/a%20b%231%25.html?v=%2Fx%26y%3D1&z=50%';
  try { const r = await q.evaluar({ indice: 0, url: u + c }); assert.strictEqual(r.falha, undefined); assert.deepStrictEqual([...new Set(pedidos)], [c]); } finally { await q.cerrar(); s.closeAllConnections(); s.close(); }
});
