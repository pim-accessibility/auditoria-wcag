'use strict';
// Servidores (protótipos e interface), escolha do browser, instalação e scripts de publicação. Sem browser.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const net = require('net');
const { spawn, spawnSync } = require('child_process');
const JSZip = require('jszip');
const servidor = require('../src/servidor');

const RAIZ = path.join(__dirname, '..');
const WIN = process.platform === 'win32';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'servidor-'));
const por = (f, t = '') => { const p = path.join(tmp, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); return p; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// Pedido em bruto: o caminho segue tal como está escrito, sem ser normalizado
function pedir(url, caminho, { metodo = 'GET', cab = {}, corpo, adiar = 0 } = {}) {
  const u = new URL(url);
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: u.port, path: caminho, method: metodo, headers: cab, agent: false }, (r) => { const l = []; r.on('data', (c) => l.push(c)); r.on('end', () => ok({ codigo: r.statusCode, cab: r.headers, texto: Buffer.concat(l).toString() })); });
    q.on('error', no); if (corpo !== undefined && adiar) q.flushHeaders();
    setTimeout(() => q.end(corpo), adiar);
  });
}
const portaLivre = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

let srv;
before(async () => {
  por('proto/index.html', 'raiz'); por('proto/sub/index.html', 'sub'); por('proto/Página inicial é.html', 'acentos'); por('proto/vazia/x.css', 'a{}');
  por('proto-secreto/x.txt', 'segredo'); por('fora/y.txt', 'segredo');
  if (!WIN) { fs.symlinkSync(path.join(tmp, 'fora'), path.join(tmp, 'proto', 'ligada')); fs.symlinkSync(path.join(tmp, 'proto', 'sub'), path.join(tmp, 'proto', 'interna')); }
  srv = await servidor.iniciar(path.join(tmp, 'proto'));
});
after(async () => { await srv.cerrar(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('protótipos: serve pastas, espaços e acentos', async () => {
  for (const [c, t] of [['/', 'raiz'], ['/index.html?a=1', 'raiz'], ['/sub/', 'sub'], ['/P%C3%A1gina%20inicial%20%C3%A9.html', 'acentos']]) { const r = await pedir(srv.url, c); assert.strictEqual(r.codigo, 200, c); assert.strictEqual(r.texto, t); }
  const r = await pedir(srv.url, '/vazia/x.css'); assert.strictEqual(r.cab['content-type'], 'text/css'); assert.strictEqual(r.cab['x-content-type-options'], 'nosniff');
  for (const c of ['/nada.html', '/vazia/']) assert.strictEqual((await pedir(srv.url, c)).codigo, 404, c);
});
test('protótipos: uma pasta sem barra final redireciona só para o próprio caminho', async () => {
  por('proto/com espaço/é/index.html', 'fundo');
  for (const [c, l] of [['/sub', '/sub/'], ['/sub?a=1&b=//x', '/sub/?a=1&b=//x'], ['//sub', '/sub/'], ['/./sub', '/sub/'], ['/sub/../sub', '/sub/'], ['/sub/..', '/'], ['/com%20espa%C3%A7o/%C3%A9', '/com%20espa%C3%A7o/%C3%A9/']]) { const r = await pedir(srv.url, c); assert.strictEqual(r.codigo, 301, c); assert.strictEqual(r.cab.location, l); assert.strictEqual(new URL(l, srv.url).host, new URL(srv.url).host); }
  assert.strictEqual((await pedir(srv.url, '/com%20espa%C3%A7o/%C3%A9/')).texto, 'fundo');
  for (const c of ['//mau.exemplo/', '//mau.exemplo', '/vazia']) { const r = await pedir(srv.url, c); assert.strictEqual(r.codigo, 404, c); assert.strictEqual(r.cab.location, undefined); }
  if (!WIN) { por('proto/\\\\mau.exemplo/index.html', 'x'); assert.strictEqual((await pedir(srv.url, '/%5C%5Cmau.exemplo')).cab.location, '/%5C%5Cmau.exemplo/'); assert.strictEqual((await pedir(srv.url, '/ligada')).codigo, 404); }
  assert.strictEqual((await fetch(`${srv.url}sub`)).url, `${srv.url}sub/`);
});
test('protótipos: nunca sai da pasta', async () => {
  for (const c of ['/..%2fproto-secreto%2fx.txt', '/../proto-secreto/x.txt', '/%2e%2e/proto-secreto/x.txt', '/sub/..%2f..%2ffora%2fy.txt', ...(WIN ? ['/..%5cfora%5cy.txt'] : ['/ligada/y.txt'])]) { const r = await pedir(srv.url, c); assert.strictEqual(r.codigo, 403, c); assert.doesNotMatch(r.texto, /segredo/); }
  if (!WIN) assert.strictEqual((await pedir(srv.url, '/interna/')).texto, 'sub');
});
test('protótipos: byte nulo, codificação inválida, métodos e anfitrião', async () => {
  for (const c of ['/a%00.html', '/%E0%A4%A', '/%']) assert.strictEqual((await pedir(srv.url, c)).codigo, 400, c);
  for (const metodo of ['POST', 'PUT', 'DELETE']) { const r = await pedir(srv.url, '/', { metodo }); assert.strictEqual(r.codigo, 405); assert.strictEqual(r.cab.allow, 'GET, HEAD'); }
  const h = await pedir(srv.url, '/', { metodo: 'HEAD' }); assert.strictEqual(h.codigo, 200); assert.strictEqual(h.texto, '');
  assert.strictEqual((await pedir(srv.url, '/', { cab: { Host: 'mau.exemplo' } })).codigo, 403);
  assert.strictEqual((await pedir(srv.url, '/')).texto, 'raiz'); // continua de pé
});
test('protótipos: um ficheiro ilegível não derruba o servidor', { skip: WIN || process.getuid() === 0 }, async () => {
  const f = por('proto/fechado.html', 'x'); fs.chmodSync(f, 0);
  assert.strictEqual((await pedir(srv.url, '/fechado.html')).codigo, 403); assert.strictEqual((await pedir(srv.url, '/')).codigo, 200);
});
test('protótipos: fecha com ligações ainda abertas', { timeout: 10000 }, async () => {
  const s = await servidor.iniciar(path.join(tmp, 'proto'));
  const c = net.connect(new URL(s.url).port, '127.0.0.1'); c.on('error', () => {}); await new Promise((r) => c.on('connect', r)); c.write('GET / HTTP/1.1\r\n'); await esperar(50);
  const venceu = await Promise.race([s.cerrar().then(() => 'fechou'), esperar(2000).then(() => 'preso')]); c.destroy(); assert.strictEqual(venceu, 'fechou');
});

// Cópia da interface com um bin/auditar.js falso, que regista cada arranque e demora um pouco
async function interfaceFalsa(nome) {
  const app = path.join(tmp, nome), dados = path.join(tmp, `${nome}-dados`), porta = await portaLivre();
  for (const d of ['src', 'site', 'package.json', 'bin/interface.js']) fs.cpSync(path.join(RAIZ, d), path.join(app, d), { recursive: true });
  fs.symlinkSync(path.join(RAIZ, 'node_modules'), path.join(app, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(app, 'bin', 'auditar.js'), `const fs=require('fs');fs.appendFileSync(${JSON.stringify(path.join(tmp, `${nome}-arranques`))},process.argv.slice(2).join(' ')+'\\n');setTimeout(()=>{},400);`);
  const filho = spawn(process.execPath, [path.join(app, 'bin', 'interface.js')], { env: { ...process.env, AUDITORIA_DADOS: dados, AUDITORIA_PORTA: String(porta) } });
  await new Promise((ok, no) => { filho.stdout.on('data', (d) => /Interface/.test(d) && ok()); filho.on('exit', () => no(new Error('não arrancou'))); });
  const url = `http://127.0.0.1:${porta}/`;
  const api = async (metodo, c, corpo, o = {}) => { const r = await pedir(url, c, { metodo, cab: { 'X-Auditoria': '1' }, corpo: corpo === undefined || Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo), ...o }); return { codigo: r.codigo, dados: JSON.parse(r.texto) }; };
  return { url, dados, filho, api, arranques: () => fs.readFileSync(path.join(tmp, `${nome}-arranques`), 'utf8').trim().split('\n'), subidas: () => fs.readdirSync(path.join(dados, '.subidas')), fechar: () => new Promise((r) => { if (filho.exitCode !== null || filho.signalCode) return r(); filho.on('exit', r); filho.kill('SIGKILL'); }) };
}
const semTrabalho = async (i) => { for (let k = 0; k < 60; k++) { if (!(await i.api('GET', '/api/estado')).dados.trabalho) return; await esperar(100); } throw new Error('o trabalho não terminou'); };

test('interface: dois pedidos simultâneos só arrancam uma auditoria', { timeout: 30000 }, async () => {
  const i = await interfaceFalsa('conc');
  try {
    // Os cabeçalhos dos dois chegam antes de qualquer corpo
    const r = await Promise.all(['a', 'b'].map((n) => i.api('POST', '/api/auditorias', { urls: [`https://${n}.exemplo/`] }, { adiar: 200 })));
    assert.deepStrictEqual(r.map((x) => x.codigo).sort(), [200, 409]);
    await semTrabalho(i); await esperar(300);
    assert.strictEqual(i.arranques().length, 1); assert.strictEqual(i.filho.exitCode, null);
    const h = (await i.api('GET', '/api/auditorias')).dados.auditorias; assert.deepStrictEqual(h.map((a) => a.estado), ['concluida']);
    assert.strictEqual((await i.api('POST', '/api/auditorias', { urls: ['https://c.exemplo/'] })).codigo, 200); // o lugar ficou livre
  } finally { await i.fechar(); }
});
test('interface: uma entrada recusada não deixa restos e diz a que campo respeita', { timeout: 30000 }, async () => {
  const i = await interfaceFalsa('restos');
  const carregar = async (nome, corpo) => { const { id } = (await i.api('POST', '/api/subidas')).dados; assert.strictEqual((await i.api('PUT', `/api/subidas/${id}/ficheiro?caminho=${encodeURIComponent(nome)}`, Buffer.from(corpo))).codigo, 200); return id; };
  try {
    for (const [nome, extra, campo] of [['mau.zip', {}, 'ficheiro'], ['x.txt', {}, 'ficheiro'], ['texto.html', {}, 'ficheiro'], ['a.html', { paginas: '{' }, 'paginas'], ['a.html', { urls: ['nada'] }, 'urls'], ['a.html', { paginas: { paginas: [{ caminho: 'b.html' }] } }, 'paginas']]) {
      const r = await i.api('POST', '/api/auditorias', { subida: await carregar(nome, nome === 'a.html' ? '<p>x</p>' : 'x'), ...extra });
      assert.strictEqual(r.codigo, 400, nome); assert.strictEqual(r.dados.campo, campo, r.dados.erro); assert.deepStrictEqual(i.subidas(), [], nome);
    }
    assert.deepStrictEqual(fs.readdirSync(i.dados).sort(), ['.subidas', '.trinco']);
    const id = await carregar('a.html', 'x'); assert.strictEqual((await i.api('DELETE', `/api/subidas/${id}`)).codigo, 200); assert.deepStrictEqual(i.subidas(), []);
    // Um ZIP válido corre com a pasta certa
    const z = new JSZip(); z.file('site/home.html', 'x'); z.file('site/app/index.html', 'x');
    assert.strictEqual((await i.api('POST', '/api/auditorias', { subida: await carregar('s.zip', await z.generateAsync({ type: 'nodebuffer' })) })).codigo, 200);
    await semTrabalho(i); assert.match(i.arranques()[0], /entrada[/\\]site --idioma/); assert.deepStrictEqual(i.subidas(), []);
  } finally { await i.fechar(); }
});
test('interface: procurarRaiz escolhe a pasta com HTML mais próxima da raiz', () => {
  process.env.AUDITORIA_DADOS = path.join(tmp, 'dados-raiz');
  const { procurarRaiz } = require('../src/interface/servidor');
  por('r1/home.html'); por('r1/app/index.html'); por('r2/fora/a/x.htm'); por('r2/fora/b/index.html'); por('r2/fora/leia.txt'); por('r3/__MACOSX/x.html'); por('r3/node_modules/y/index.html');
  const p = (x) => path.join(tmp, x);
  assert.strictEqual(procurarRaiz(p('r1')), p('r1')); assert.strictEqual(procurarRaiz(p('r2')), p('r2/fora/b')); assert.throws(() => procurarRaiz(p('r3')), /nenhum ficheiro HTML/);
  assert.strictEqual(procurarRaiz(p('r1'), { paginas: [{ caminho: 'index.html#a' }] }), p('r1/app'));
});

test('chrome: ordem de escolha e caminhos por sistema', () => {
  const C = require('../src/chrome');
  assert.strictEqual(C.chromeDisponivel('/x', { env: { CHROME_PATH: '/y' } }), '/x'); assert.strictEqual(C.chromeDisponivel(null, { env: { CHROME_PATH: '/y' } }), '/y');
  assert.strictEqual(C.chromeDisponivel(null, { env: {}, escolha: null, existe: () => true }), undefined); // Chromium do Playwright
  assert.throws(() => C.chromeDisponivel(null, { env: {}, escolha: null, existe: () => false }), /Não encontrei nenhum Chrome/);
  const sistema = C.candidatos(); assert.strictEqual(C.chromeDisponivel(null, { env: {}, escolha: null, existe: (p) => p === sistema[1] }), sistema[1]);
  const mac = C.candidatos('darwin', {}, '/Users/zé'); assert.ok(mac.includes('/Users/zé/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') && mac.some((x) => /Chromium/.test(x)) && mac.some((x) => /Edge/.test(x)));
  assert.ok(C.candidatos('win32', { LOCALAPPDATA: 'C:\\u' }).includes('C:\\u\\Google\\Chrome\\Application\\chrome.exe')); assert.ok(C.candidatos('linux').includes('/usr/bin/chromium'));
});
test('instalar: só termina bem com um browser que abre mesmo, e é esse que fica escolhido', async () => {
  const { instalar } = require('../scripts/instalar'), FALTA = 'browserType.launch: \n╔═══╗\n║ Host system is missing dependencies to run browsers. ║\n╚═══╝';
  // «abre»: os browsers que passam a prova (undefined é o do Playwright); «escolhido»: o que ficou gravado
  const correr = async (o) => { const ditos = [], provados = [], r = { atalhos: 0 }; r.codigo = await instalar({ env: {}, plataforma: 'linux', sistema: () => [], atalho: () => { r.atalhos++; return true; }, gravar: (c) => { r.escolhido = c || 'playwright'; }, avisar: (t) => ditos.push(t), provar: async (c) => { provados.push(c); return (o.abre || []).includes(c) ? null : o.erro || FALTA; }, ...o }); return { ...r, provados, texto: ditos.join('\n') }; };
  const bom = await correr({ chromium: () => true, abre: [undefined] }); assert.strictEqual(bom.codigo, 0); assert.strictEqual(bom.atalhos, 1); assert.strictEqual(bom.escolhido, 'playwright'); assert.deepStrictEqual(bom.provados, [undefined]);
  // Instalado, mas sem as bibliotecas do sistema: não é sucesso
  const libs = await correr({ chromium: () => true }); assert.strictEqual(libs.codigo, 1); assert.strictEqual(libs.atalhos, 0); assert.strictEqual(libs.escolhido, undefined);
  assert.match(libs.texto, /faltam bibliotecas do sistema/); assert.match(libs.texto, /^ +npx playwright install-deps chromium$/m); assert.match(libs.texto, /palavra-passe de administrador/); assert.match(libs.texto, /instale o Google Chrome/);
  const mac = await correr({ chromium: () => true, plataforma: 'darwin', erro: 'rebentou' }); assert.strictEqual(mac.codigo, 1); assert.match(mac.texto, /rebentou/); assert.doesNotMatch(mac.texto, /install-deps/);
  // O do sistema serve se abrir, pela ordem dada, também quando o do Playwright se instalou
  for (const chromium of [() => false, () => true]) { const r = await correr({ chromium, sistema: () => ['/Apps/Mau', '/Apps/Chrome'], abre: ['/Apps/Chrome'] }); assert.strictEqual(r.codigo, 0); assert.strictEqual(r.atalhos, 1); assert.strictEqual(r.escolhido, '/Apps/Chrome'); assert.match(r.texto, /\/Apps\/Chrome/); }
  const nenhum = await correr({ chromium: () => false, sistema: () => ['/Apps/Mau'] }); assert.strictEqual(nenhum.codigo, 1); assert.strictEqual(nenhum.atalhos, 0); assert.match(nenhum.texto, /\/Apps\/Mau/);
  const sem = await correr({ chromium: () => false }); assert.strictEqual(sem.codigo, 1); assert.strictEqual(sem.atalhos, 0); assert.match(sem.texto, /Instale o Google Chrome/);
  const env = await correr({ chromium: () => false, env: { CHROME_PATH: process.execPath }, abre: [process.execPath, '/Apps/Chrome'], sistema: () => ['/Apps/Chrome'] }); assert.strictEqual(env.escolhido, process.execPath); assert.match(env.texto, /CHROME_PATH/);
  assert.strictEqual((await correr({ chromium: () => true, abre: [undefined], atalho: () => false })).codigo, 1);
  assert.strictEqual((await correr({ chromium: () => true, abre: [undefined], gravar: () => { throw new Error('sem permissão'); } })).codigo, 1);
  const antigo = await correr({ versaoNode: '18.19.1', chromium: () => { throw new Error('não devia instalar'); } }); assert.strictEqual(antigo.codigo, 1); assert.match(antigo.texto, /20 ou superior/);
  assert.match(require('../package.json').scripts.instalar, /^npm ci && node scripts\/instalar\.js$/);
});
test('atalho macOS: funciona numa pasta com espaços e acentos', { skip: process.platform !== 'darwin', timeout: 60000 }, () => {
  const app = path.join(tmp, "Ação d'Auditoria (cópia)"), casa = path.join(tmp, 'Casa do Zé'), marca = path.join(tmp, 'abriu');
  fs.mkdirSync(path.join(app, 'scripts'), { recursive: true }); fs.mkdirSync(path.join(app, 'bin')); fs.mkdirSync(casa);
  fs.copyFileSync(path.join(RAIZ, 'scripts/instalar-atalho.js'), path.join(app, 'scripts/instalar-atalho.js'));
  fs.writeFileSync(path.join(app, 'bin/iniciar.js'), `require('fs').writeFileSync(${JSON.stringify(marca)}, __dirname)`);
  const r = spawnSync(process.execPath, [path.join(app, 'scripts/instalar-atalho.js')], { env: { ...process.env, HOME: casa }, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr);
  const feito = path.join(casa, 'Desktop', 'Auditoria WCAG.app'); assert.ok(fs.existsSync(feito));
  const correr = () => spawnSync(process.execPath, [path.join(app, 'scripts/instalar-atalho.js')], { env: { ...process.env, HOME: casa }, encoding: 'utf8' }).status;
  const id = () => spawnSync('codesign', ['-dv', feito], { encoding: 'utf8' }).stderr, nasceu = () => fs.statSync(feito).ino;
  assert.match(id(), /Identifier=com\.pim-accessibility\.auditoria-wcag/); assert.strictEqual(spawnSync('codesign', ['-v', feito]).status, 0, 'assinatura válida');
  const antes = nasceu(); assert.strictEqual(correr(), 0); assert.strictEqual(nasceu(), antes, 'um atalho igual não se recria');
  spawnSync('osacompile', ['-o', feito, '-e', 'return 1']); assert.strictEqual(correr(), 0); assert.match(id(), /Identifier=com\.pim-accessibility/, 'um atalho antigo é substituído');
  const o = spawnSync('osascript', [path.join(feito, 'Contents/Resources/Scripts/main.scpt')], { encoding: 'utf8' }); assert.strictEqual(o.status, 0, o.stderr); assert.ok(fs.existsSync(marca));
});

// Um git falso, para simular falhas de rede; sleep sem espera
function gitFalso(nome, corpo) {
  const d = path.join(tmp, nome); fs.mkdirSync(d); const reg = path.join(d, 'pedidos');
  fs.writeFileSync(path.join(d, 'git'), `#!/bin/sh\necho "$*" >> "${reg}"\n${corpo}\n`, { mode: 0o755 }); fs.writeFileSync(path.join(d, 'sleep'), '#!/bin/sh\n', { mode: 0o755 });
  return { env: { ...process.env, PATH: `${d}:${process.env.PATH}`, REMOTO: 'x' }, pedidos: () => (fs.existsSync(reg) ? fs.readFileSync(reg, 'utf8') : '') };
}
const BASH = fs.existsSync('/bin/bash') ? '/bin/bash' : 'bash'; // no macOS é o 3.2
test('publicar.sh: compatível com o Bash 3.2 e nunca publica sem saber se o ramo existe', { skip: WIN, timeout: 60000 }, () => {
  const sh = path.join(RAIZ, 'scripts/github/publicar.sh'), id = '20270110-0930-a1b2c3';
  assert.doesNotMatch(fs.readFileSync(sh, 'utf8').replace(/#.*$/gm, ''), /\b(mapfile|readarray|declare -A)\b|\$\{\w+(,,|\^\^)\}/);
  const g = gitFalso('git-rede', 'case "$*" in *fetch*|ls-remote*) exit 128;; esac');
  const correr = (t) => spawnSync(BASH, [sh, 'apagar', por('ids.txt', t), path.join(tmp, 'fichas.json')], { env: g.env, encoding: 'utf8' });
  const vazio = correr(''); assert.strictEqual(vazio.status, 1); assert.match(vazio.stdout, /Nenhum identificador/); assert.doesNotMatch(vazio.stderr, /unbound/);
  assert.match(correr('../x').stdout, /Identificador inválido/); assert.strictEqual(g.pedidos(), '');
  const r = correr(id); assert.strictEqual(r.status, 1, r.stderr); assert.match(r.stdout, /Não foi possível atualizar/); assert.match(g.pedidos(), /ls-remote/); assert.doesNotMatch(g.pedidos(), /push|commit/);
});
test('pagina.yml: uma falha de rede não publica uma lista vazia', { skip: WIN }, () => {
  const y = fs.readFileSync(path.join(RAIZ, '.github/workflows/pagina.yml'), 'utf8');
  const passo = /relatórios\n {8}run: \|\n((?: {10}.*\n)+)/.exec(y)[1].replace(/^ {10}/gm, '');
  const correr = (nome, corpo) => { const t = path.join(tmp, `runner-${nome}`); fs.mkdirSync(t); const r = spawnSync(BASH, ['-e', por(`${nome}.sh`, passo)], { cwd: RAIZ, env: { ...gitFalso(nome, corpo).env, RUNNER_TEMP: t, GITHUB_REPOSITORY: 'a/b' } }); return { codigo: r.status, indice: fs.existsSync(path.join(t, 'pagina/relatorios/indice.json')) }; };
  const falha = correr('pagina-falha', 'exit 128'); assert.notStrictEqual(falha.codigo, 0); assert.strictEqual(falha.indice, false);
  assert.deepStrictEqual(correr('pagina-nova', 'exit 0'), { codigo: 0, indice: true });
});
