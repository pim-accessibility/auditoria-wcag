'use strict';
// Aviso de cookies: analisa-se, fecha-se com a escolha que menos autoriza e a página mede-se sem nada por cima.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http'); const fs = require('fs'); const os = require('os'); const path = require('path');
const navegador = require('../src/motores/navegador');
const carregar = require('../src/carregar');
const cookies = require('../src/cookies');
const evidencias = require('../src/evidencias');
const { limites } = require('../src/informe/limites');
const { limitador } = require('../src/paralelo');
const { chromeDisponivel } = require('../src/chrome');

const doc = (corpo) => `<!doctype html><html lang="pt"><head><title>Teste</title></head><body><main><h1>Título</h1><p style="color:#999">Texto claro da página</p><p><a href="/outra">Outra</a></p></main>${corpo}</body></html>`;
const aviso = (botoes, fim = "document.cookie='visto='+this.id;document.getElementById('av').remove()") => `<div id="av" role="dialog" aria-label="Aviso" style="position:fixed;inset:0;background:#fff"><p style="color:#aaa">Usamos cookies para melhorar o site.</p>${botoes.map(([id, t]) => `<button id="${id}" onclick="${fim}">${t}</button>`).join('')}</div>`;
const noInicio = (av) => doc('').replace('<body>', `<body>${av}`);
const PAGINAS = {
  '/inicio': (c) => noInicio(/visto=/.test(c) ? '' : aviso([['r', 'Rejeitar']])).replace('<main>', '<div><p style="color:#bbb">Bloco claro</p></div><main>'),
  '/rotulos': () => doc(aviso([['a', 'Aceitar todos'], ['n', 'Use necessary cookies only']])),
  '/obrigado': () => doc(aviso([['a', 'Accept all'], ['r', 'No, thanks']])),
  '/aceitarnec': () => doc(aviso([['a', 'Aceitar todos'], ['n', 'Aceitar cookies necessários']])),
  '/informado': () => doc('<div role="dialog" id="av" style="position:fixed;bottom:0"><p>Consentimento informado para o tratamento de dados</p><button onclick="document.cookie=\'visto=mal\'">Aceito</button></div>'),
  '/texto': () => doc('<div role="dialog" id="av" style="position:fixed;bottom:0"><p>Diga o que acha dos cookies</p><textarea></textarea><button onclick="document.cookie=\'visto=mal\'">Aceito</button></div>'),
  '/envia': () => doc('<form method="post" action="/recebe" id="av" class="cookie-banner" style="position:fixed;bottom:0"><p>Cookies</p><button type="submit">Aceitar</button></form>'),
  '/video': (c) => doc(`<iframe title="Vídeo" src="/filme" style="width:300px;height:200px"></iframe>${/visto=/.test(c) ? '' : aviso([['r', 'Rejeitar']])}`),
  '/filme': () => '<!doctype html><html lang="pt"><title>f</title><body><p>Filme</p></body></html>',
  '/sai': (c) => doc(/visto=/.test(c) ? '' : aviso([['r', 'Rejeitar']], "document.cookie='visto=r';location='/outra'")),
  '/rejeitar': (c) => doc(/visto=/.test(c) ? '' : aviso([['a', 'Aceitar tudo'], ['g', 'Gerir opções'], ['r', 'Rejeitar tudo']])),
  '/necessarios': () => doc(aviso([['a', 'Aceitar'], ['n', 'Usar apenas os necessários']])),
  '/aceitar': () => doc(aviso([['g', 'Mais opções'], ['a', 'Acepto']])),
  '/ligacao': () => doc(`<div id="av" style="position:fixed;bottom:0">Cookies <a href="/outra">Rejeitar</a><button id="a" onclick="document.cookie='visto=a';this.parentNode.remove()">Aceitar</button></div>`),
  '/sombra': () => doc('<div id="h" style="position:fixed;bottom:0"></div><script>const s=h.attachShadow({mode:"open"});s.innerHTML="<p>Cookies</p><button>Reject all</button>";s.querySelector("button").onclick=()=>{document.cookie="visto=r";h.remove()}</script>'),
  '/moldura': () => doc('<iframe id="av" title="Aviso" src="/quadro" style="position:fixed;bottom:0;width:400px;height:150px"></iframe>'),
  '/quadro': () => '<!doctype html><html lang="pt"><title>q</title><body><p>Cookies</p><button onclick="document.cookie=\'visto=r\';parent.document.getElementById(\'av\').remove()">Rechazar todas</button></body></html>',
  '/teimoso': () => doc(aviso([['r', 'Rejeitar']], 'void 0')),
  '/passos': () => doc(aviso([['r', 'Rejeitar']], "this.parentNode.innerHTML='<p>Cookies guardados</p><button onclick=&quot;document.cookie=\\'visto=2\\';document.getElementById(\\'av\\').remove()&quot;>Fechar</button>'")),
  '/boletim': () => doc('<div id="av" role="dialog" style="position:fixed;bottom:0">Receba novidades. Ver a política de cookies.<label>Email <input type="email"></label><button onclick="document.cookie=\'visto=mal\'">Aceitar</button></div>'),
  '/conteudo': () => doc('<section><h2>Política de cookies</h2><button onclick="document.cookie=\'visto=mal\'">Aceitar</button></section>'),
  '/outra': () => doc('<p id="outra">outra</p>')
};
let srv, base, nav; const pedidos = [];
before(async () => {
  srv = http.createServer((q, r) => { const p = PAGINAS[q.url]; pedidos.push(`${q.method} ${q.url}`); r.writeHead(p ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(p ? p(q.headers.cookie || '') : ''); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${srv.address().port}`;
  nav = await navegador.crear({ chrome: chromeDisponivel(), viewport: { width: 1366, height: 768 }, leitor: false, limite: limitador(3) });
});
after(async () => { if (nav) await nav.cerrar(); srv.close(); });
async function abrir(rota, extra = {}) {
  const pagina = { url: base + rota, nombre: rota, indice: 0, ...extra }, ctx = await nav.navegador.newContext(), page = await ctx.newPage();
  await page.addInitScript(require('../src/localizador').FONTE); await carregar.verificar(page, pagina);
  const r = { pagina, aberto: await page.locator('#av, #h').count(), visto: (await ctx.cookies()).filter((c) => c.name === 'visto').map((c) => c.value)[0] || null, url: page.url() }; await ctx.close(); return r;
}

test('cookies: escolhe rejeitar, depois só os necessários e só no fim aceitar', { timeout: 90000 }, async () => {
  const l = await Promise.all(['/rejeitar', '/necessarios', '/aceitar', '/ligacao', '/sombra', '/moldura'].map((r) => abrir(r)));
  assert.deepStrictEqual(l.map((x) => [x.pagina.cookies && x.pagina.cookies.escolha, x.visto, x.aberto]), [['rejeitar', 'r', 0], ['necessarios', 'n', 0], ['aceitar', 'a', 0], ['aceitar', 'a', 0], ['rejeitar', 'r', 0], ['rejeitar', 'r', 0]]);
  assert.ok(l.every((x) => x.url === x.pagina.url && x.pagina.cookies.fechado), 'nunca sai da página');
  assert.strictEqual(l[3].pagina.cookies.botao, 'Aceitar', 'uma ligação para outra página não é um botão');
});
test('cookies: não mexe no que não é um aviso, segue um segundo passo e diz quando não consegue fechar', { timeout: 90000 }, async () => {
  const [bol, cont, passos, teimoso, manter] = await Promise.all([abrir('/boletim'), abrir('/conteudo'), abrir('/passos'), abrir('/teimoso'), abrir('/rejeitar', { manterCookies: true })]);
  assert.deepStrictEqual([bol, cont, manter].map((x) => [x.pagina.cookies, x.visto]), [[undefined, null], [undefined, null], [undefined, null]]);
  assert.strictEqual(passos.aberto, 0); assert.strictEqual(passos.visto, '2'); assert.strictEqual(passos.pagina.cookies.escolha, 'rejeitar');
  assert.strictEqual(teimoso.pagina.cookies.fechado, false); assert.strictEqual(teimoso.pagina.consentimento, undefined);
  for (const [p, re] of [[passos.pagina, [/que rechaza/, /que rejeita/]], [teimoso.pagina, [/no se pudo cerrar/, /não se conseguiu fechar/]], [{ cookies: { fechado: true, botao: 'Acepto', escolha: 'aceitar' } }, [/«Acepto», que acepta\. No se reconoció/, /«Acepto», que aceita\. Não se reconheceu/]]])
    ['es', 'pt'].forEach((i, k) => assert.match(limites([{ pagina: 0, texto: cookies.limites(p)[0] }], i)[0].texto, re[k]));
});
test('cookies: o aviso é analisado, a página mede-se sem ele e as capturas mostram os dois', { timeout: 120000 }, async () => {
  const pagina = { url: `${base}/rejeitar`, nombre: 'x', indice: 0 }; await nav.verificar(pagina); const r = await nav.analizar(pagina);
  const de = (re) => r.resultados.filter((x) => x.regla === 'axe:color-contrast' && re.test(x.elemento.xpath || ''));
  const [noAviso, naPagina] = [de(/^aviso-de-cookies:.*div\[1\]\/p\[1\]$/), de(/^\/html.*main\[1\]\/p\[1\]$/)]; assert.strictEqual(noAviso.length, 1); assert.strictEqual(naPagina.length, 1);
  const m = r.medidas[naPagina[0].elemento.xpath]; assert.ok(m && !m.inconclusa, 'o texto da página já não está tapado');
  assert.strictEqual(r.avisos.length, 0, r.avisos.join('; '));
  const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'cookies-'));
  try {
    const p = (x) => ({ grupo: 'axe:color-contrast', ocurrencias: [{ xpath: x.elemento.xpath, paginas: [0] }] });
    const e = await evidencias.capturar({ datos: { patrones: [p(noAviso[0]), p(naPagina[0])], problemas: [] }, paginas: [pagina], saida, navegador: nav.navegador, limite: limitador(2) });
    assert.deepStrictEqual(e, { total: 2, guardadas: 2 });
  } finally { fs.rmSync(saida, { recursive: true, force: true }); }
});
test('cookies: rótulos que rejeitam ou só aceitam os necessários ganham a «aceitar»', { timeout: 60000 }, async () => {
  const l = await Promise.all(['/rotulos', '/obrigado', '/aceitarnec'].map((r) => abrir(r))); assert.deepStrictEqual(l.map((x) => [x.pagina.cookies.escolha, x.visto]), [['necessarios', 'n'], ['rejeitar', 'r'], ['necessarios', 'n']]);
});
test('cookies: não toca noutros diálogos, nunca envia um formulário e volta à página pedida', { timeout: 90000 }, async () => {
  pedidos.length = 0; const [inf, txt, env, sai] = await Promise.all(['/informado', '/texto', '/envia', '/sai'].map((r) => abrir(r)));
  assert.deepStrictEqual([inf, txt].map((x) => [x.pagina.cookies, x.visto]), [[undefined, null], [undefined, null]]);
  assert.strictEqual(env.pagina.cookies.fechado, false); assert.ok(!pedidos.some((x) => /^POST/.test(x)), pedidos.join(' '));
  assert.strictEqual(sai.url, sai.pagina.url); assert.strictEqual(sai.aberto, 0); assert.strictEqual(sai.pagina.cookies.fechado, true);
});
test('cookies: um aviso no início do corpo não se confunde com a página; um iframe de fora não conta como falha', { timeout: 120000 }, async () => {
  const pagina = { url: `${base}/inicio`, nombre: 'x', indice: 0 }, video = { url: `${base}/video`, nombre: 'v', indice: 0 };
  await nav.verificar(pagina); const r = await nav.analizar(pagina); await nav.verificar(video); const v = await nav.analizar(video); assert.deepStrictEqual(v.avisos, []);
  const cor = r.resultados.filter((x) => x.regla === 'axe:color-contrast').map((x) => x.elemento), noAviso = cor.find((e) => e.xpath.startsWith(cookies.PREFIXO)), naPagina = cor.find((e) => e.xpath === '/html[1]/body[1]/div[1]/p[1]');
  assert.match(noAviso.html, /Usamos cookies/); assert.match(naPagina.html, /Bloco claro/); assert.strictEqual(noAviso.xpath, `${cookies.PREFIXO}${naPagina.xpath}`);
  assert.match(r.medidas[noAviso.xpath].colorTexto, /170, 170, 170/); assert.match(r.medidas[naPagina.xpath].colorTexto, /187, 187, 187/);
});
