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
const PAGINAS = {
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
  srv = http.createServer((q, r) => { const p = PAGINAS[q.url]; pedidos.push(q.url); r.writeHead(p ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(p ? p(q.headers.cookie || '') : ''); });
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
  for (const [p, re] of [[passos.pagina, [/que rechaza/, /que rejeita/]], [teimoso.pagina, [/no se pudo cerrar/, /não se conseguiu fechar/]], [{ cookies: { fechado: true, botao: 'Acepto', escolha: 'aceitar' } }, [/«Acepto», porque no había/, /«Acepto», porque não havia/]]])
    ['es', 'pt'].forEach((i, k) => assert.match(limites([{ pagina: 0, texto: cookies.limite(p) }], i)[0].texto, re[k]));
});
test('cookies: o aviso é analisado, a página mede-se sem ele e as capturas mostram os dois', { timeout: 120000 }, async () => {
  const pagina = { url: `${base}/rejeitar`, nombre: 'x', indice: 0 }; await nav.verificar(pagina); const r = await nav.analizar(pagina);
  const de = (re) => r.resultados.filter((x) => x.regla === 'axe:color-contrast' && re.test(x.elemento.xpath || ''));
  const [noAviso, naPagina] = [de(/div\[1\]\/p\[1\]$/), de(/main\[1\]\/p\[1\]$/)]; assert.strictEqual(noAviso.length, 1); assert.strictEqual(naPagina.length, 1);
  const m = r.medidas[naPagina[0].elemento.xpath]; assert.ok(m && !m.inconclusa, 'o texto da página já não está tapado');
  assert.strictEqual(r.avisos.length, 0, r.avisos.join('; '));
  const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'cookies-'));
  try {
    const p = (x) => ({ grupo: 'axe:color-contrast', ocurrencias: [{ xpath: x.elemento.xpath, paginas: [0] }] });
    const e = await evidencias.capturar({ datos: { patrones: [p(noAviso[0]), p(naPagina[0])], problemas: [] }, paginas: [pagina], saida, navegador: nav.navegador, limite: limitador(2) });
    assert.deepStrictEqual(e, { total: 2, guardadas: 2 });
  } finally { fs.rmSync(saida, { recursive: true, force: true }); }
});
