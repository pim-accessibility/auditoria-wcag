'use strict';
// Login feito pela pessoa: a sessão chega a todos os motores, não fica gravada, e uma página de login nunca passa pela página pedida.
const { test, before, after } = require('node:test'); const assert = require('node:assert'); const http = require('http');
const fs = require('fs'); const os = require('os'); const path = require('path'); const { spawn, execFileSync } = require('child_process'); const { chromium } = require('playwright');
const { chromeDisponivel } = require('../src/chrome'); const { iniciarSessao, ocultarSegredos } = require('../src/login'); const carregar = require('../src/carregar');
const { args } = require('../bin/auditar');

const SEGREDO = 'segredo-cookie-91827', LOCAL = 'segredo-local-55', SEPARADOR = 'segredo-separador-77', SENHA = 'senha-de-teste-4411';
const doc = (t, c) => `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>${t}</title></head><body><main><h1>${t}</h1>${c}</main></body></html>`;
const LOGIN = doc('Entrar', '<form method="post" action="/login"><label>Utilizador <input name="u" autocomplete="username"></label><label>Senha <input type="password" name="p" autocomplete="current-password"></label><button>Entrar</button></form>');
const exige = (armazem, valor) => `<script>if(${armazem}.getItem('t')!=='${valor}')location.replace('/login')</script>`;
let srv, base, tmp, chrome, pedidos = [], envios = 0;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'login-')); chrome = chromeDisponivel();
  srv = http.createServer((q, r) => {
    const p = q.url.split('?')[0], dentro = (q.headers.cookie || '').includes(`s=${SEGREDO}`); pedidos.push([p, dentro]);
    const enviar = (x, h = {}) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...h }); r.end(x); };
    if (q.method === 'POST') { envios++; let c = ''; q.on('data', (d) => { c += d; }); return q.on('end', () => {
      if (!c.includes(SENHA)) return enviar(LOGIN);
      enviar(doc('A entrar', `<script>localStorage.setItem('t','${LOCAL}');sessionStorage.setItem('t','${SEPARADOR}');const q=indexedDB.open('b',1);q.onupgradeneeded=()=>q.result.createObjectStore('o');q.onsuccess=()=>{const t=q.result.transaction('o','readwrite');t.objectStore('o').put('sim','t');t.oncomplete=()=>location.replace('/conta')}</script>`), { 'set-cookie': `s=${SEGREDO}; HttpOnly; Path=/` }); }); }
    if (p === '/login') return enviar(LOGIN);
    if (p === '/index.php') return enviar(dentro && !/r=login/.test(q.url) ? doc('Rota privada', '<p>x</p>') : LOGIN);
    // Ecrãs de login no mesmo endereço, em formas menos simples
    if (p === '/registo') return enviar(doc('Conta', '<form><input name="u"><input type="password"></form><form><input type="password"><input type="password"></form>'));
    if (p === '/perfil') return enviar(doc('Perfil', '<form><input type="password"><input type="password"></form><form><input type="password"></form>'));
    if (p === '/criar') return enviar(doc('Criar', '<form><input name="u"><input type="password" autocomplete="new-password"></form>'));
    if (p === '/widget') return enviar(doc('Widget', `<p>${'texto da área privada '.repeat(30)}</p><iframe src="/login" width="400" height="300"></iframe>`));
    if (p === '/soltos') return enviar(doc('Soltos', '<input name="u"><input type="password"><input type="password"><input type="password">'));
    if (p === '/moldura') return enviar(doc('Conta', '<iframe src="/login" width="400" height="300"></iframe>'));
    if (p === '/presa') return enviar('<title>x</title><script>for(;;);</script>');
    // Entra sozinha: para a execução completa, em que ninguém escreve na janela
    if (p === '/login-auto') return q.url.includes('?') ? enviar(LOGIN) : enviar(LOGIN + `<script>document.querySelector('[name=p]').value='${SENHA}';document.forms[0].submit()</script>`);
    if (p === '/mesma') return enviar(dentro ? doc('Mesma', '<p>dentro</p>') : LOGIN);
    if (!dentro) { r.writeHead(302, { location: '/login?volta=' + p }); return r.end(); }
    if (p === '/conta') return enviar(doc('Conta privada', `<nav><a href="/sair?sesskey=chave998877&amp;x=1">Sair</a><a href="/a;jsessionid=${SEGREDO}">A</a></nav><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="20" height="20"><input type="hidden" value="oculto-5566"><input name="csrf_token" value="chave998877">`));
    if (p === '/local') return enviar(exige('localStorage', LOCAL) + doc('Local', '<p>x</p>'));
    if (p === '/base') return enviar(doc('Base', '<script>const q=indexedDB.open("b",1);q.onupgradeneeded=()=>{location.replace("/login")};q.onsuccess=()=>{q.result.transaction("o").objectStore("o").get("t").onsuccess=(e)=>{if(e.target.result!=="sim")location.replace("/login")}}</script>'));
    if (p === '/separador') return enviar(exige('sessionStorage', SEPARADOR) + doc('Separador', '<p>x</p>'));
    if (p === '/senha') return enviar(doc('Mudar senha', '<label>Atual <input type="password"></label><label>Nova <input type="password"></label>'));
    if (p === '/sem-permissao') { r.writeHead(302, { location: '/conta?codigo=abc' }); return r.end(); }
    r.writeHead(404); r.end();
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => { srv.closeAllConnections(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

let sessao;
test('continuar antes de entrar volta a pedir o login; depois a sessão serve', async () => {
  let janela, n = 0; const fases = [];
  sessao = await iniciarSessao({ chrome, url: `${base}/conta`, pagina: { url: `${base}/conta` }, oculto: true, aoAbrir: (p) => { janela = p; }, avisar: (f, a) => fases.push([f, !!a]),
    esperar: async () => { if (++n === 1) return; await janela.fill('[name=p]', SENHA); await janela.click('button'); await janela.waitForURL('**/conta'); } });
  assert.deepStrictEqual(fases, [['login', false], ['login-verificar', false], ['login', true], ['login-verificar', false]]);
});

test('cada tipo de sessão chega à página, e a página de login não passa pela pedida', async () => {
  const b = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  const abrir = async (rota, login) => { const p = { url: base + rota, login }, ctx = await b.newContext(carregar.opcoesSessao(p)); await carregar.injetarSessao(ctx, p); await ctx.addInitScript(carregar.FONTE_CALMA);
    try { const page = await ctx.newPage(); await carregar.carregar(page, p); return (await page.title()) + (p.duvidaLogin ? ' ?' : ''); } catch (e) { return e.codigo || e.message; } finally { await ctx.close(); } };
  try {
    for (const [rota, titulo] of [['/conta', 'Conta privada'], ['/local', 'Local'], ['/separador', 'Separador'], ['/senha', 'Mudar senha ?'], ['/base', 'Base'], ['/perfil', 'Perfil ?'], ['/criar', 'Criar ?'], ['/widget', 'Widget ?'], ['/soltos', 'Soltos ?'], ['/index.php?r=conta', 'Rota privada'], ['/mesma', 'Mesma']]) assert.strictEqual(await abrir(rota, sessao), titulo, rota);
    const vazia = { estado: { cookies: [], origins: [] }, separador: {}, url: null };
    for (const rota of ['/conta', '/mesma']) assert.strictEqual(await abrir(rota, vazia), 'sessao', rota);
    for (const rota of ['/registo', '/moldura', '/index.php?r=login']) assert.strictEqual(await abrir(rota, sessao), 'sessao', rota);
    assert.strictEqual(await abrir('/separador', { ...sessao, separador: {} }), 'sessao');
    assert.strictEqual(await abrir('/login', undefined), 'Entrar', 'sem sessão, a página de login avalia-se normalmente');
  } finally { await b.close(); }
});

test('fechar a janela de login abre outra, com o login já feito; se o Chrome fechar, explica', async () => {
  let janela; const avisos = []; const op = { chrome, url: `${base}/conta`, pagina: { url: `${base}/conta` }, oculto: true };
  const r = await iniciarSessao({ ...op, avisar: (f, a) => avisos.push(a), aoAbrir: (p) => { janela = p; },
    esperar: async () => { const primeira = janela; await primeira.fill('[name=p]', SENHA); await primeira.click('button'); await primeira.waitForURL('**/conta'); await primeira.close(); while (janela === primeira) await new Promise((ok) => setTimeout(ok, 50)); assert.strictEqual(await janela.title(), 'Conta privada'); } });
  assert.ok(r.estado.cookies.some((c) => c.value === SEGREDO)); assert.ok(avisos.some((a) => /abriu-se outra/.test(a || '')));
  await assert.rejects(iniciarSessao({ ...op, aoAbrir: (p) => { janela = p; }, esperar: () => { janela.context().browser().close(); return new Promise(() => {}); } }), /Chrome do login foi fechado/);
});

test('opções: --login com e sem endereço, e onde não se pode usar', () => {
  assert.strictEqual(args(['--login', '--url', 'https://a.pt/']).login, true);
  assert.strictEqual(args(['--url', 'https://a.pt/', '--login', 'https://a.pt/entrar']).login, 'https://a.pt/entrar');
  for (const a of [['--login'], ['--login', 'a.pt', '--url', 'https://a.pt/'], ['--login', '--url', 'https://a.pt/', '--lote', '1/2']]) assert.throws(() => args(a), /--login/);
});

test('uma página que não responde não prende a confirmação da sessão', async () => {
  const avisos = []; let n = 0; const parar = new Error('parar');
  await assert.rejects(iniciarSessao({ chrome, url: `${base}/login`, pagina: { url: `${base}/presa` }, prazo: 6000, oculto: true, avisar: (f, a) => avisos.push(a), esperar: async () => { if (n++) throw parar; } }), parar);
  assert.match(avisos.at(-1), /não respondeu a tempo/);
});

test('resultados: as chaves saem, cada uma com a sua marca, e o resto fica', () => {
  const c = 'abc123def456ghi', t = 'zzz999yyy888xxx777www';
  const login = { estado: { cookies: [{ value: c, httpOnly: true }, { value: 'pt-PT' }], origins: [{ localStorage: [{ name: 'app', value: JSON.stringify({ t, nome: 'Maria da Conceição', menu: ['/ajuda/perguntas-frequentes-2026', '/empresa/politica-de-privacidade-2026'], accessToken: 'curta-mas-secreta' }) }, { name: 'comprimido', value: '\ud800' + 'x1'.repeat(20) }] }] }, separador: { 'https://a.pt': { slug: 'politica-de-privacidade-2026' } } };
  const M = '…[a-p]{6}', usar = (x) => ocultarSegredos(x, login), igual = (x) => assert.strictEqual(usar(x), x), muda = (x, re) => assert.match(usar(x), new RegExp(`^${re}$`));
  // Endereços, nomes e botões continuam como estavam
  for (const x of ['/ajuda/perguntas-frequentes-2026', '/empresa/politica-de-privacidade-2026', 'https://a.pt/?author=3&residencia=4', '<a>Maria da Conceição</a>', '<input type="text" value="Lisboa">', '<input type="submit" name="auth" value="Entrar">', '<html lang="pt-PT">']) igual(x);
  muda('<a href="/x?token=1&amp;pagina=2">', `<a href="/x\\?token=${M}&amp;pagina=2">`); muda(`https://a.pt/;jsessionid=${c}?q=sapato`, `https://a\\.pt/;jsessionid=${M}\\?q=sapato`); muda('/wp-login.php?action=logout&_wpnonce=a1b2', `/wp-login\\.php\\?action=logout&_wpnonce=${M}`); muda(t, M); muda('curta-mas-secreta', M);
  muda('<input value="s3" type="hidden">', `<input value="${M}" type="hidden">`); muda('<input type=hidden value="cort', `<input type=hidden value="${M}`); muda('<div data-csrf-token="x9">', `<div data-csrf-token="${M}">`);
  // Diferentes continuam diferentes, iguais continuam iguais, e repetir não muda nada
  const a = usar('/p?token=1'), b = usar('/p?token=2'); assert.notStrictEqual(a, b); assert.strictEqual(usar('/p?token=1'), a); assert.strictEqual(usar(a), a); assert.notStrictEqual(usar(t), usar(c));
});

test('consolidação: ocultar chaves não muda os problemas nem a ordem do menu', () => {
  const { consolidar, navVazio, qwVazio } = require('../src/consolidar'), sensibles = require('../config/reglas-sensibles.json'), descartes = require('../config/descartes.json');
  const el = (n, k) => ({ xpath: `/html[1]/body[1]/a[${n}]`, html: `<a href="/i?token=${k}${n}"></a>` }), bruto = () => [0, 1].map((indice) => ({ indice, qw: { ...qwVazio(), falha: null }, nav: { ...navVazio(), falha: null,
    navegacion: (indice ? [2, 1, 3] : [1, 2, 3]).map((n) => ({ n: indice && n === 3 ? 'Outro nome' : `Item ${n}`, h: `https://a.pt/i?token=chave${n}` })),
    resultados: [1, 2].map((n) => ({ pagina: indice, herramienta: 'axe', regla: 'axe:link-name', codigoRegla: 'link-name', nombreRegla: 'x', criteriosPropios: ['2.4.4'], act: null, veredicto: 'fallo', mensaje: 'm', elemento: el(n, 'chave') })) } }));
  const paginas = [0, 1].map((indice) => ({ indice, nombre: `p${indice}`, url: `https://a.pt/${indice}` })), login = { estado: { cookies: [], origins: [] }, separador: {} };
  const ver = (pp) => { const d = consolidar({ paginas, porPagina: pp, sensibles, descartes, base: null, nvda: null }); return { r: d.resumen, c: d.criterios.map((x) => [x.id || x.num, x.estado]), p: d.patrones.map((g) => [g.id, g.estado, g.criterios, g.paginas, (g.ocurrencias || []).map((o) => o.xpath)]) }; };
  const oculto = bruto(); for (const x of oculto) ocultarSegredos(x, login); assert.ok(!JSON.stringify(oculto).includes('chave1')); const antes = ver(bruto()); assert.ok(antes.p.length); for (const k of ['3.2.3', '3.2.4']) assert.ok(antes.p.some((x) => x[2].includes(k)), `${k} tem de aparecer nos dados originais`); assert.deepStrictEqual(ver(oculto), antes);
});

test('desvios: diz onde acabou a página, também quando só mudam os parâmetros', () => {
  const d = carregar.desvio; assert.strictEqual(d('https://a.pt/i?r=conta', 'https://a.pt/i?r=conta&x=1'), null); assert.strictEqual(d('https://a.pt/i/', 'https://a.pt/i'), null);
  assert.strictEqual(d('https://a.pt/i?r=conta', 'https://a.pt/i?r=inicio'), 'https://a.pt/i?…'); assert.strictEqual(d('https://a.pt/conta', 'https://a.pt/inicio?s=1'), 'https://a.pt/inicio');
});

test('página pública: sem opção de login, e um pedido que a traga não a ativa', () => {
  const { validar } = require('../scripts/github/pedido'), raiz = path.join(__dirname, '..');
  for (const f of ['site/index.html', 'scripts/github/executar.js', '.github/workflows/auditar.yml']) assert.doesNotMatch(fs.readFileSync(path.join(raiz, f), 'utf8'), /login/i, f);
  const p = validar({ urls: ['https://a.pt/'], login: { url: 'https://a.pt/entrar' }, sessao: 'x', cookies: ['x'] }); for (const k of ['login', 'sessao', 'cookies']) assert.ok(!(k in p), k);
  for (const u of ['--login', 'https://utilizador:senha@a.pt/']) assert.throws(() => validar({ urls: [u] }), u);
});

test('cancelar durante o login fecha a janela', { skip: process.platform === 'win32' || (process.platform === 'linux' && !process.env.DISPLAY) }, async () => {
  const f = spawn(process.execPath, [path.join(__dirname, '../bin/auditar.js'), '--login', '--url', `${base}/conta`, '--saida', path.join(tmp, 'cancelada')]);
  await new Promise((ok) => f.stdout.on('data', (d) => /Faça o login/.test(d) && ok()));
  const filhos = execFileSync('pgrep', ['-P', String(f.pid)], { encoding: 'utf8' }).trim().split('\n').map(Number); assert.ok(filhos.length);
  f.kill('SIGTERM'); assert.strictEqual(await new Promise((ok) => f.on('close', ok)), 143);
  const vivo = (p) => { try { process.kill(p, 0); return true; } catch (e) { return false; } }; for (let i = 0; i < 50 && filhos.some(vivo); i++) await new Promise((ok) => setTimeout(ok, 100)); assert.ok(!filhos.some(vivo));
});

// Abre mesmo uma janela: em Linux sem ecrã não é possível
test('auditoria completa com login: usa a sessão, não a grava e não a deixa no registo', { skip: process.platform === 'linux' && !process.env.DISPLAY }, async () => {
  const saida = path.join(tmp, 'saida'); pedidos = []; envios = 0; let texto = '';
  const f = spawn(process.execPath, [path.join(__dirname, '../bin/auditar.js'), '--login', `${base}/login-auto`, '--url', `${base}/conta`, '--url', `${base}/sem-permissao`, '--url', `${base}/login-auto?r=conta`, '--idioma', 'pt', '--saida', saida, '--formatos', 'html', '--sem-leitor']);
  const juntar = (d) => { const antes = texto; texto += d; if (!/Faça o login/.test(antes) && /Faça o login/.test(texto)) setTimeout(() => f.stdin.write('\n'), 4000); };
  f.stdout.on('data', juntar); f.stderr.on('data', juntar); f.stdin.on('error', () => {});
  const codigo = await new Promise((ok) => f.on('close', ok));
  assert.strictEqual(codigo, 0, texto);
  assert.match(texto, /Sessão confirmada: 3 página/); assert.strictEqual(envios <= pedidos.filter(([p]) => p === '/login-auto').length, true, 'só a janela do login envia o formulário');
  assert.ok(!pedidos.some(([p]) => p === '/sair'), 'nunca termina a sessão'); assert.ok(pedidos.filter(([p]) => p === '/conta').every(([, d]) => d), 'todos os motores usaram a sessão');
  const r = JSON.parse(fs.readFileSync(path.join(saida, 'resultados.json'), 'utf8'));
  assert.strictEqual(r.paginas[1].redirecionada, `${base}/conta`, 'diz que acabou noutra página, sem os parâmetros');
  assert.strictEqual(r.paginas[2].falha.codigo, 'sessao', 'a página de login nunca passa por outra que só difere nos parâmetros');
  assert.ok(r.paginas.slice(0, 2).every((p) => !p.falha && !p.semQualweb && !('login' in p))); assert.ok(JSON.stringify(r).includes('1.1.1'));
  const tudo = []; const ver = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? ver(path.join(d, e.name)) : tudo.push(path.join(d, e.name)); }; ver(saida);
  for (const s of [SEGREDO, LOCAL, SEPARADOR, SENHA, 'chave998877', 'oculto-5566']) { assert.ok(!texto.includes(s)); for (const x of tudo) assert.ok(!fs.readFileSync(x).includes(s), `${s} em ${x}`); }
});

test('testes.yml: o grupo login corre com ecrã em Linux, para não saltar os testes que abrem janelas', () => {
  const y = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/testes.yml'), 'utf8');
  assert.match(y, /run: xvfb-run -a node --test testes\/login\.test\.js\n\s+if: matrix\.grupo == 'login'/);
});
