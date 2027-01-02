'use strict';
// Regressão do desempenho: o que se ganhou em tempo não pode custar resultados. Contam-se cargas, percursos e esperas pedidas, nunca segundos.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { chromeDisponivel } = require('../src/chrome');
const { capacidad, limitador } = require('../src/paralelo');
const navegador = require('../src/motores/navegador');
const qualweb = require('../src/motores/qualweb');
const teclado = require('../src/motores/teclado');
const complementares = require('../src/motores/complementares');
const carregar = require('../src/carregar');
const evidencias = require('../src/evidencias');

const VISTA = { width: 1366, height: 768 }, X = (s) => `/html[1]/body[1]/${s}`;
const doc = (corpo, css = '') => `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Teste</title><style>body{font:16px sans-serif}${css}</style></head><body>${corpo}</body></html>`;
const variada = (n) => doc(`<h1>Página ${n}</h1><a href="#fim">Saltar para o fim</a><a href="#nada">Saltar para nada</a><img src="/so-${n}.png"><p style="color:#bbb">fraco ${n}</p><a href="#p" onfocus="this.blur()">perde</a>
  <div onclick="void 0" style="width:700px">largo</div><button onmouseenter="d.hidden=false">dica</button><p id="d" hidden>ajuda ${n}</p><label>Senha <input type="password" onpaste="return false"></label><p id="fim">fim</p>`);
const PAGINAS = {
  '/calma': doc('<h1>Calma</h1><p>texto</p>'),
  '/tarde': doc('<h1>Tarde</h1><script>setTimeout(()=>{const p=document.createElement("p");p.id="veio";p.textContent="tarde";document.body.append(p)},1000)</script>'),
  '/sombra': doc('<h1>Sombra</h1><div id="h"></div><script>const r=h.attachShadow({mode:"open"});setTimeout(()=>{r.innerHTML="<p>veio</p>"},1000)</script>'),
  '/atributo': doc('<h1>Atributo</h1><script>setTimeout(()=>{document.body.className="veio"},1000)</script>'),
  '/hover': doc(`<button id="a">js</button><button class="c">css</button><button id="g">guardado</button><button id="n">nada</button><p id="x" hidden>dica js</p><p class="d">dica css</p><p id="y" hidden>dica guardada</p>
    <script>const st=window.setTimeout;a.onmouseenter=()=>setTimeout(()=>{x.hidden=false},300);a.onmouseleave=()=>{x.hidden=true};let t;g.onmouseenter=()=>{t=st(()=>{y.hidden=false},290)};g.onmouseleave=()=>{clearTimeout(t);y.hidden=true}</script>`, '.d{visibility:hidden}.c:hover~.d{visibility:visible;transition:visibility 0s .3s}'),
  // A 390 px a página deixa de responder logo depois da carga
  '/presa': doc('<h1>Presa</h1><a href="#x">x</a><script>if(innerWidth===390)addEventListener("load",()=>setTimeout(()=>{for(;;);},0))</script>'),
  // Como em www.w3.org/WAI: a descida da carga mostra a ligação para o topo, que depois se esconde com uma transição
  '/topo': doc('<h1 style="margin-bottom:5000px">Topo</h1><a href="#t" id="t">Voltar ao topo</a><script>addEventListener("scroll",()=>t.classList.toggle("v",scrollY>100))</script>', '#t{position:fixed;bottom:0;opacity:0;transition:opacity .8s}#t.v{opacity:1}'),
  // Só a primeira carga muda sozinha para outra página, aos 5 s
  '/refresca': () => doc(`${visitas('/refresca') === 1 ? '<script>setTimeout(()=>{location="/dentro"},5000)</script>' : ''}<h1>Original</h1><a href="#a">a</a><a href="#b">b</a><div style="width:700px">largo</div>`),
  // Muda uma classe aos 1000 ms sem setTimeout; a imagem só é lenta na primeira carga
  '/repete': doc('<h1>Repete</h1><img src="/lenta.png?repete" alt="x"><script>const i=setInterval(()=>{document.body.className="veio";clearInterval(i)},1000)</script>'),
  '/worker': doc('<h1>Worker</h1><img src="/lenta.png?worker" alt="x"><script>new Worker(URL.createObjectURL(new Blob(["setTimeout(()=>postMessage(1),1000)"]))).onmessage=()=>{document.body.className="veio"}</script>'),
  '/sondagem': doc('<h1>Sondagem</h1><script>setInterval(()=>{window.n=(window.n||0)+1},100)</script>'),
  '/cola': doc('<h1>Cola</h1><a href="#a">a</a><input type="password" autocomplete="current-password" aria-label="s" onpaste="document.body.prepend(Object.assign(document.createElement(\'button\'),{textContent:\'novo\',tabIndex:3}))"><a href="#b">b</a>'),
  '/salta': doc(`<a href="#a">a</a><a href="#b" onfocus="setTimeout(()=>{location='/dentro'},400)">b</a>${'<a href="#c">c</a>'.repeat(3)}`),
  // Cada elemento demora: a etapa inteira passa do prazo, mas nenhum passo isolado
  '/pesada': doc(`<h1>Pesada</h1>${Array.from({ length: 45 }, (_, i) => `<p><a href="#${i}" style="color:#999">ligação ${i}</a></p>`).join('')}<script>setInterval(()=>{},50);addEventListener('focusin',()=>{const t=performance.now();while(performance.now()-t<220);})</script>`),
  '/dentro': doc('<h1>Dentro</h1>'), '/v1': variada(1), '/v2': variada(2), '/v3': variada(3)
};
const chrome = chromeDisponivel(process.env.CHROME_PATH);
let srv, base, nav, tmp, pedidos = [], lentas = new Set();
const visitas = (u) => pedidos.filter((x) => x === u).length;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desempenho-'));
  srv = http.createServer((q, s) => {
    pedidos.push(q.url); const h = typeof PAGINAS[q.url] === 'function' ? PAGINAS[q.url]() : PAGINAS[q.url], responder = () => { s.writeHead(h ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); s.end(h || ''); };
    if (q.url === '/devagar') return setTimeout(() => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(PAGINAS['/dentro']); }, 500);
    if (q.url.startsWith('/lenta.png') && !lentas.has(q.url)) { lentas.add(q.url); return setTimeout(responder, 900); }
    responder();
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${srv.address().port}`;
  nav = await navegador.crear({ chrome, viewport: VISTA, leitor: false, limite: limitador(3) });
});
after(async () => { if (nav) await nav.cerrar(); srv.closeAllConnections(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const aberta = async (fn, url, op) => { const x = await nav.abrir({ url: base + url, espera: 1 }, VISTA, false, op); try { return await fn(x); } finally { await x.ctx.close(); } };
const corpo = (x, h) => x.page.setContent(doc(h), { waitUntil: 'load' });
const regras = (f) => f.ejecucion.map((e) => `${e.regla}|${e.resultado}`);

// ---------- Limitador
test('limitador: respeita o máximo e a ordem de chegada, e liberta o lugar em erro', async () => {
  const correr = limitador(2), ordem = []; let ativos = 0, maximo = 0;
  const tarefa = (i) => correr(async () => { ordem.push(i); maximo = Math.max(maximo, ++ativos); await espera(5); ativos--; if (i % 3 === 0) throw new Error(`falha ${i}`); return i; });
  const r = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => tarefa(i)));
  assert.deepStrictEqual(ordem, [0, 1, 2, 3, 4, 5, 6, 7, 8]); assert.strictEqual(maximo, 2);
  assert.deepStrictEqual(r.map((x) => (x.status === 'rejected' ? x.reason.message : x.value)), ['falha 0', 1, 2, 'falha 3', 4, 5, 'falha 6', 7, 8]);
  await assert.rejects(correr(() => { throw new Error('síncrona'); }), /síncrona/); assert.strictEqual(await correr(() => 'livre'), 'livre');
});
test('capacidad: o pedido ganha à variável, fica entre 1 e 8, e sem pedido depende da máquina', () => {
  const antes = process.env.AUDITAR_PARALELO;
  try {
    process.env.AUDITAR_PARALELO = '5'; assert.deepStrictEqual([capacidad(), capacidad(2), capacidad('3'), capacidad(0), capacidad(50)], [5, 2, 3, 1, 8]);
    process.env.AUDITAR_PARALELO = 'x'; const n = capacidad(); assert.ok(Number.isInteger(n) && n >= 1 && n <= 8);
  } finally { if (antes === undefined) delete process.env.AUDITAR_PARALELO; else process.env.AUDITAR_PARALELO = antes; }
});

// ---------- Cargas
test('carga: as cargas seguintes são mais curtas, mas esperam pelo que a primeira viu chegar tarde', { timeout: 60000 }, async () => {
  const veio = { '/calma': 'true', '/tarde': '!!document.querySelector("#veio")', '/sombra': '!!h.shadowRoot.querySelector("p")', '/atributo': 'document.body.className === "veio"' };
  for (const [url, prova] of Object.entries(veio)) {
    const pagina = { url: base + url }, pedidas = [];
    for (let i = 0; i < 2; i++) {
      const ctx = await nav.navegador.newContext({ viewport: VISTA }), page = await ctx.newPage(); let ms = 0;
      const original = page.waitForTimeout.bind(page); page.waitForTimeout = (n) => { ms += n; return original(n); };
      try { assert.strictEqual(await carregar.carregar(page, pagina), null); assert.strictEqual(await page.evaluate(prova), true, `${url}, carga ${i + 1}`); } finally { await ctx.close(); }
      pedidas.push(ms);
    }
    assert.ok(pagina.carga.total >= pagina.carga.elementos && pagina.carga.elementos > 0);
    if (url === '/calma') assert.ok(pedidas[1] < pedidas[0] / 2, `${pedidas}`); else assert.ok(pagina.carga.ultima > 0, url);
  }
});
test('carga: uma referência com mais elementos do que a página tem não encurta a espera; «espera» explícita respeita-se', { timeout: 30000 }, async () => {
  for (const [pagina, minimo] of [[{ url: `${base}/calma`, carga: { elementos: 9999, total: 9999, ultima: 0, idade: 0 } }, 1400], [{ url: `${base}/calma`, espera: 1700, carga: { elementos: 1, total: 1, ultima: 0, idade: 0 } }, 1700]]) {
    const ctx = await nav.navegador.newContext(), page = await ctx.newPage(); await page.goto(pagina.url);
    try { const t = await page.evaluate(() => performance.now()); await carregar.estabilizar(page, pagina); assert.ok(await page.evaluate(() => performance.now()) - t >= minimo); } finally { await ctx.close(); }
  }
});

test('carga: não mede a meio de uma transição provocada pela descida, nem na primeira carga nem nas seguintes', { timeout: 30000 }, async () => {
  const pagina = { url: `${base}/topo` };
  for (let i = 0; i < 2; i++) { const x = await nav.abrir(pagina, VISTA); try { assert.deepStrictEqual(await x.page.evaluate(() => [scrollY, getComputedStyle(t).opacity, document.getAnimations().length]), [0, '0', 0], `carga ${i + 1}`); } finally { await x.ctx.close(); } }
});
test('carga: mudanças de setInterval e de worker contam pela idade da página, mesmo que a segunda carga seja mais rápida', { timeout: 60000 }, async () => {
  for (const u of ['/repete', '/worker']) {
    const pagina = { url: base + u };
    for (let i = 0; i < 2; i++) { const x = await nav.abrir(pagina, VISTA); try { assert.strictEqual(await x.page.evaluate(() => document.body.className), 'veio', `${u}, carga ${i + 1}`); } finally { await x.ctx.close(); } }
  }
  // Um temporizador repetido que não mudou nada na primeira carga não obriga as seguintes a esperar
  const pagina = { url: `${base}/sondagem` }, idades = [];
  for (let i = 0; i < 2; i++) { const x = await nav.abrir(pagina, VISTA); try { idades.push(await x.page.evaluate(() => window.n)); } finally { await x.ctx.close(); } }
  assert.ok(idades[1] < idades[0], idades.join());
});

// ---------- Teclado
test('teclado: uma só passagem a 1366 serve todas as verificações, e a página verificada é aproveitada', { timeout: 90000 }, async () => {
  const original = teclado.percorrer, vistas = []; teclado.percorrer = (page, op) => { vistas.push(page.viewportSize().width); return original(page, op); };
  try {
    pedidos = []; const p = { indice: 0, url: `${base}/v1` }; await nav.verificar(p); const f = await nav.analizar(p, Promise.resolve({ resultados: [], correctos: [] }));
    assert.deepStrictEqual(vistas.sort(), [1366, 390]); assert.deepStrictEqual(f.avisos, []);
    // Principal (a da verificação), 390, com movimento, as três da ampliação, as quatro da interação e a do nome à vista
    assert.strictEqual(pedidos.filter((u) => u === '/v1').length, 11);
    assert.deepStrictEqual(regras(f).filter((r) => /trampa/.test(r)), ['playwright:trampa-teclado|passed', 'playwright:trampa-teclado|passed']);
    for (const r of ['foco-sin-indicador', 'orden-foco', 'foco-retirado', 'foco-invisible', 'cambio-al-foco', 'saltar-contenido']) assert.strictEqual(regras(f).filter((x) => x.startsWith(`playwright:${r}|`)).length, 1, r);
    assert.deepStrictEqual(f.resultados.filter((x) => x.codigoRegla === 'foco-retirado').map((x) => x.elemento.xpath), [X('a[3]')]);
    assert.deepStrictEqual(f.resultados.filter((x) => x.codigoRegla === 'saltar-contenido').map((x) => x.elemento.xpath), [X('a[2]')]);
    assert.strictEqual(f.teclado.pasos.length, 5);
  } finally { teclado.percorrer = original; }
});
test('teclado: foco retirado com atraso, mudança lenta de endereço e popup ficam na paragem certa', { timeout: 60000 }, async () => {
  await aberta(async (x) => {
    await corpo(x, '<a href="#a">a</a><a href="#b" onfocus="setTimeout(()=>this.blur(),50)">b</a><a href="#c">c</a>');
    const p = await teclado.percorrer(x.page); assert.deepStrictEqual(p.pasos.map((f) => f.retirado), [false, true, false]); assert.strictEqual(p.fim, 'saida');
  }, '/calma');
  await aberta(async (x) => {
    await corpo(x, `<a href="#a">a</a><a href="#b" onfocus="location='${base}/devagar'">b</a><a href="#c">c</a>`);
    const p = await teclado.percorrer(x.page); assert.strictEqual(p.cambio, 'url'); assert.deepStrictEqual(p.pasos.map((f) => f.xpath), [X('a[1]')]);
  }, '/calma');
  await aberta(async (x) => {
    await corpo(x, `<a href="#a">a</a><a href="#b" onfocus="window.open('${base}/dentro')">b</a><a href="#c">c</a>`);
    const p = await teclado.percorrer(x.page); assert.strictEqual(p.cambio, 'popup'); assert.deepStrictEqual(p.pasos.map((f) => f.xpath), [X('a[1]')]);
    assert.strictEqual(await x.page.evaluate(() => /native code/.test(String(window.open))), true, 'window.open volta ao original');
  }, '/calma');
});

test('teclado: mudança de página ou popup centenas de ms depois do foco detetam-se até ao fim e atribuem-se a quem os causou', { timeout: 90000 }, async () => {
  for (const [acao, cambio] of [["location='/dentro'", 'url'], ["window.open('/dentro')", 'popup']]) for (const depois of [0, 3, 30]) await aberta(async (x) => {
    await x.page.goto(`${base}/calma`); await x.page.evaluate((h) => { document.body.innerHTML = h; }, `<a href="#a">a</a><a href="#b" onfocus="setTimeout(()=>{${acao}},400)">b</a>${'<a href="#c">c</a>'.repeat(depois)}`);
    const p = await teclado.percorrer(x.page); assert.strictEqual(p.cambio, cambio, `${cambio}, ${depois} depois`); assert.strictEqual(p.causa && p.causa.xpath, X('a[2]'));
  }, '/calma');
  const f = await nav.analizar({ indice: 0, url: `${base}/salta` }, { resultados: [], correctos: [] });
  assert.deepStrictEqual(f.resultados.filter((x) => x.codigoRegla === 'cambio-al-foco').map((x) => x.elemento.xpath), [X('a[2]')]); assert.strictEqual(f.teclado.cambio, 'url');
});
test('teclado: uma janela pedida entre a última leitura e a procura de temporizadores não se perde, mesmo que o browser a anuncie tarde', { timeout: 30000 }, async () => {
  await aberta(async (x) => {
    await corpo(x, `<a href="#a">a</a><a href="#b" onfocus="setTimeout(()=>window.open('${base}/dentro'),1200)">b</a>`);
    const { page } = x, avaliar = page.evaluate.bind(page), ouvir = page.on.bind(page); let esperou = false;
    page.evaluate = async (f, a) => { if (!esperou && typeof f === 'function' && /marcado\(/.test(String(f))) { esperou = true; await page.waitForTimeout(1400); } return avaliar(f, a); };
    page.on = (ev, f) => ouvir(ev, ev === 'popup' ? (p) => setTimeout(f, 1000, p) : f);
    const p = await teclado.percorrer(page); assert.strictEqual(esperou, true); assert.strictEqual(p.cambio, 'popup'); assert.strictEqual(p.causa && p.causa.xpath, X('a[2]'));
  }, '/calma');
});
test('teclado: compara com o endereço da carga e não com o do início do percurso', { timeout: 30000 }, async () => {
  await aberta(async (x) => { await corpo(x, '<a href="#a">a</a>'); assert.strictEqual((await teclado.percorrer(x.page, { url: `${base}/outra` })).cambio, 'url'); assert.strictEqual((await teclado.percorrer(x.page)).cambio, null); }, '/calma');
});

// ---------- Página principal
test('página principal: se muda sozinha ou envelhece à espera do QualWeb, carrega-se outra e nada se atribui à página errada', { timeout: 120000 }, async () => {
  const depois = (ms) => new Promise((ok) => setTimeout(ok, ms, { resultados: [], correctos: [] }));
  pedidos = []; const p = { indice: 0, url: `${base}/refresca` }; await nav.verificar(p); const f = await nav.analizar(p, depois(7000));
  assert.deepStrictEqual(f.avisos, []); assert.deepStrictEqual(regras(f).filter((r) => /reflow-320|barras/.test(r)), ['playwright:reflow-320|warning', 'playwright:barras-fijas-320x256|passed']);
  assert.deepStrictEqual(f.teclado.pasos.map((x) => x.xpath), [X('a[1]'), X('a[2]')]); assert.strictEqual(f.teclado.cambio, null);
  pedidos = []; const v = { indice: 0, url: `${base}/v1` }; await nav.verificar(v); await nav.analizar(v, depois(11000)); assert.strictEqual(visitas('/v1'), 12, 'uma carga a mais: a principal passou da idade máxima');
});
test('página principal: colar o valor de prueba não altera a página que o teclado e o reflow medem', { timeout: 60000 }, async () => {
  const f = await nav.analizar({ indice: 0, url: `${base}/cola` }, { resultados: [], correctos: [] });
  assert.deepStrictEqual(f.teclado.pasos.map((x) => x.papel), ['link', 'input password', 'link']); assert.ok(regras(f).includes('playwright:orden-foco|passed')); assert.ok(regras(f).includes('playwright:pegar-bloqueado|passed'));
});

// ---------- Hover
test('hover: conteúdo com 300 ms de atraso é detetado, por script ou por CSS, também com a máquina ocupada', { timeout: 90000 }, async () => {
  const analisar = () => { const l = []; return complementares.analizar({ abrir: nav.abrir, pagina: { url: `${base}/hover` }, viewport: VISTA, r: (regla, x) => ({ regla, ...x }), ej: () => {}, avisos: l, limites: l, correr: limitador(1), depois: null })
    .then((f) => ({ l, h: f.resultados.filter((x) => x.regla === 'hover-foco').map((x) => x.elemento.xpath) })); };
  for (const { l, h } of await Promise.all([analisar(), analisar(), analisar()])) { assert.deepStrictEqual(l, []); assert.deepStrictEqual(h, [X('button[1]'), X('button[2]'), X('button[3]')]); }
});

// ---------- Paralelo
test('paralelo: os mesmos resultados, pela mesma ordem, com 1 e com 3 lugares', { timeout: 180000 }, async () => {
  const saidas = [];
  for (const n of [1, 3]) {
    const limite = limitador(n), qw = await qualweb.crear({ chrome, viewport: VISTA, limite }), nv = await navegador.crear({ chrome, viewport: VISTA, limite });
    try {
      const uma = async (i) => { const p = { indice: i, url: `${base}/v${i + 1}` }; await nv.verificar(p); const pq = qw.evaluar(p), rn = await nv.analizar(p, pq); return { rq: await pq, rn: { ...rn, capturas: rn.capturas.map((c) => c.id) } }; };
      saidas.push(n === 1 ? [await uma(0), await uma(1)] : await Promise.all([uma(0), uma(1)]));
    } finally { await qw.cerrar(); await nv.cerrar(); }
  }
  assert.deepStrictEqual(JSON.parse(JSON.stringify(saidas[1])), JSON.parse(JSON.stringify(saidas[0])));
  assert.ok(saidas[0].every((x) => x.rn.lectura && x.rn.escala.vistas.length === 4 && !x.rn.avisos.length));
});
test('QualWeb: páginas avaliadas ao mesmo tempo não trocam resultados, e uma falha não estraga as outras', { timeout: 120000 }, async () => {
  const qw = await qualweb.crear({ chrome, viewport: VISTA, limite: limitador(3) });
  try {
    const rs = await Promise.all([...[1, 2, 3].map((n) => qw.evaluar({ indice: n, url: `${base}/v${n}` })), qw.evaluar({ indice: 9, url: 'http://127.0.0.1:1/' })]);
    rs.slice(0, 3).forEach((r, i) => {
      assert.strictEqual(r.falha, undefined); const h = [...r.resultados, ...r.correctos].map((x) => String(x.elemento.html)), outras = [1, 2, 3].filter((n) => n !== i + 1);
      assert.ok(h.some((y) => y.includes(`/so-${i + 1}.png`))); assert.ok(!h.some((y) => outras.some((n) => y.includes(`/so-${n}.png`)))); assert.ok(r.resultados.every((x) => x.pagina === i + 1));
    });
    assert.ok(rs[3].falha); assert.deepStrictEqual(qw.errores.map((e) => e.pagina), [9]);
    assert.strictEqual((await qw.evaluar({ indice: 4, url: `${base}/v1` })).falha, undefined, 'depois de uma falha continua a funcionar');
  } finally { await qw.cerrar(); }
});
test('etapa bloqueada: fica um aviso, as outras terminam e o lugar volta a estar livre', { timeout: 120000 }, async () => {
  const limite = limitador(1), nv = await navegador.crear({ chrome, viewport: VISTA, leitor: false, limite, prazo: 15000 });
  try {
    const f = await nv.analizar({ indice: 0, url: `${base}/presa` }, { resultados: [], correctos: [] });
    assert.strictEqual(f.avisos.length, 1, f.avisos.join('; ')); assert.match(f.avisos[0], /^foco tapado: .*sem resposta em 15 s/);
    const r = regras(f); assert.ok(!r.some((x) => x.startsWith('playwright:foco-tapado'))); for (const x of ['reflow-320|passed', 'orden-foco|passed', 'zoom-200|passed', 'hover-foco|inapplicable']) assert.ok(r.includes(`playwright:${x}`), x);
    assert.strictEqual(await limite(() => 'livre'), 'livre');
  } finally { await nv.cerrar(); }
});

test('prazo: renova-se com o progresso, e uma etapa longa que avança não se perde', { timeout: 240000 }, async () => {
  const nv = await navegador.crear({ chrome, viewport: VISTA, leitor: false, limite: limitador(2), prazo: 9000 });
  try {
    const f = await nv.analizar({ indice: 0, url: `${base}/pesada` }, { resultados: [], correctos: [] });
    assert.deepStrictEqual(f.avisos, []); const e = (r) => f.ejecucion.find((x) => x.regla === `playwright:${r}`);
    assert.strictEqual(e('hover-foco').n.provados, 40); assert.strictEqual(e('foco-sin-indicador').n.comprobados, 45); assert.strictEqual(e('foco-tapado').n.focos, 45); assert.strictEqual(e('contraste-pixeles').n.medidos, 45);
  } finally { await nv.cerrar(); }
});

// ---------- Capturas
test('evidências: uma carga por dimensão, nomes pela ordem dos problemas e o browser recebido fica aberto', { timeout: 60000 }, async () => {
  const p = (grupo, xpath) => ({ pagina: 0, grupo, ocurrencias: [{ xpath }] }), datos = { patrones: [], problemas: [p('a', X('h1[1]')), p('playwright:foco-sin-indicador', X('a[1]')), p('playwright:reflow-320', X('div[1]')), p('a', X('p[1]')), p('a', X('p[99]'))] };
  const indices = [];
  for (const n of [1, 3]) {
    pedidos = []; const saida = path.join(tmp, String(n)), r = await evidencias.capturar({ datos, paginas: [{ url: `${base}/v1` }], chrome, saida, navegador: nav.navegador, limite: limitador(n) });
    assert.deepStrictEqual(r, { total: 5, guardadas: 4 }); assert.strictEqual(pedidos.filter((u) => u === '/v1').length, 2); assert.ok(nav.navegador.isConnected());
    indices.push(fs.readFileSync(path.join(saida, 'evidencias', 'indice.json'), 'utf8'));
  }
  assert.strictEqual(indices[0], indices[1]);
  assert.deepStrictEqual(Object.values(JSON.parse(indices[0])).map((v) => v.archivo), ['evidencias/p01-0001.jpg', 'evidencias/p01-0002.jpg', null, 'evidencias/p01-0004.jpg', 'evidencias/p01-0005.jpg']);
});
