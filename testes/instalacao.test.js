'use strict';
// Instalar, abrir e verificar: escolha do browser, trinco da pasta de dados, launcher, atalho de Linux e «npm run verificar». Sem browser.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const net = require('net');
const { spawn, spawnSync } = require('child_process');
const C = require('../src/chrome'); const trinco = require('../src/interface/trinco'); const { pedir, estado } = require('../src/interface/porta');

const RAIZ = path.join(__dirname, '..'), WIN = process.platform === 'win32', VERSAO = require('../package.json').version;
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'instalacao-'))), vivos = [], servidores = []; // o que um teste falhado deixar aberto fecha-se no fim: senão o processo nunca acabava
after(() => { for (const s of servidores) { if (s.closeAllConnections) s.closeAllConnections(); s.close(); } for (const p of vivos) try { process.kill(p, 'SIGKILL'); } catch (e) { /* já saiu */ } fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (f, ms = 8000) => { for (const fim = Date.now() + ms; Date.now() < fim; await esperar(50)) if (await f()) return true; return false; };
const portaLivre = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const guiao = (dir, nome, corpo) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, nome); fs.writeFileSync(f, `#!/bin/sh\n${corpo}\n`, { mode: 0o755 }); return f; };

// ---------- browser
test('chrome: usa o browser que a instalação provou, sem passar à frente de --chrome nem de CHROME_PATH', () => {
  const escolha = { caminho: '/provado' }, existe = () => true;
  assert.strictEqual(C.chromeDisponivel(null, { env: {}, escolha, existe }), '/provado', 'mesmo com o do Playwright instalado, que pode não abrir');
  assert.strictEqual(C.chromeDisponivel('/x', { env: { CHROME_PATH: '/y' }, escolha, existe }), '/x'); assert.strictEqual(C.chromeDisponivel(null, { env: { CHROME_PATH: '/y' }, escolha, existe }), '/y');
  assert.strictEqual(C.chromeDisponivel(null, { env: {}, escolha, existe: (p) => p !== '/provado' }), undefined, 'se o provado desapareceu, volta à ordem habitual');
  const f = path.join(tmp, 'escolha.json'); assert.strictEqual(C.lerEscolha(f), null);
  for (const mau of ['', '{', 'null', '{}', '{"caminho":3}', '[]']) { fs.writeFileSync(f, mau); assert.strictEqual(C.lerEscolha(f), null, mau); }
  C.gravarEscolha('/a b/chrome', f); assert.deepStrictEqual(C.lerEscolha(f), { caminho: '/a b/chrome' }); C.gravarEscolha(undefined, f); assert.deepStrictEqual(C.lerEscolha(f), { playwright: true });
});
test('chrome: o Chromium em snap fica para o fim e só serve depois de provado', { skip: WIN }, () => {
  const l = C.candidatos('linux'); assert.strictEqual(l[0], '/usr/bin/google-chrome'); assert.strictEqual(l.at(-1), '/snap/bin/chromium'); assert.ok(l.indexOf('/usr/bin/microsoft-edge') < l.indexOf('/usr/bin/chromium'));
  const encaminha = guiao(path.join(tmp, 'snap'), 'chromium-browser', 'exec /snap/bin/chromium "$@"'), normal = guiao(path.join(tmp, 'snap'), 'chromium', 'exec /usr/lib/chromium/chromium "$@"');
  assert.strictEqual(C.ehSnap('/snap/bin/chromium'), true); assert.strictEqual(C.ehSnap(encaminha), true); assert.strictEqual(C.ehSnap(normal), false);
  assert.strictEqual(C.doSistema(fs.existsSync, [encaminha, normal]), normal); assert.strictEqual(C.doSistema(fs.existsSync, [encaminha]), null);
  assert.strictEqual(C.chromeDisponivel(null, { env: {}, escolha: { caminho: encaminha } }), encaminha);
});
test('provar: um browser que existe mas não abre não passa', { skip: WIN, timeout: 60000 }, async () => {
  const mau = guiao(path.join(tmp, 'mau'), 'chrome', 'echo "chrome: error while loading shared libraries: libnspr4.so: cannot open shared object file" >&2; exit 127');
  const erro = await C.provar(mau); assert.ok(erro); assert.strictEqual(C.faltamBibliotecas(erro), true, erro);
  // Os dois programas do Playwright têm de abrir, e um browser que não responde não prende a instalação
  const falso = (abre) => { const pedidos = []; return { pedidos, playwright: () => ({ chromium: { executablePath: () => '/pw/chrome', launch: async (o) => { pedidos.push(o.executablePath); if (!abre(o.executablePath)) throw new Error('não abre'); return { newPage: async () => ({ goto: async () => {}, title: async () => 'prova' }), close: async () => {} }; } } }) }; };
  const bom = falso(() => true); assert.strictEqual(await C.provar(undefined, bom), null); assert.deepStrictEqual(bom.pedidos, [undefined, '/pw/chrome']);
  assert.match(await C.provar(undefined, falso((p) => !p)), /não abre/);
  assert.match(await C.provar('/x', { prazo: 100, playwright: () => ({ chromium: { launch: () => new Promise(() => {}) } }) }), /não respondeu a tempo/);
});
test('pdf: um caminho com #, % e ? chega ao browser como endereço válido', async () => {
  const { generar } = require('../src/informe/pdf'); let pedido; const parar = new Error('parar'), rutaHtml = path.join(tmp, 'Açúcar 100% #1?', 'informe.html');
  const navegador = { isConnected: () => true, newPage: async () => ({ goto: async (u) => { pedido = u; throw parar; }, close: async () => {} }) };
  await assert.rejects(generar({ rutaHtml, titulo: 't', navegador }), parar); assert.strictEqual(require('url').fileURLToPath(pedido), rutaHtml); assert.strictEqual(new URL(pedido).hash, '');
});

// ---------- trinco
const escrever = (pasta, t) => { fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, trinco.NOME), typeof t === 'string' ? t : JSON.stringify(t)); };
test('trinco: abandonado, com o pid reutilizado ou estragado não prende; um vivo prende', async () => {
  const p = path.join(tmp, 'trinco'), morto = spawnSync(process.execPath, ['-e', '']).pid, marca = trinco.arranque(process.pid), inicio = Date.now() - process.uptime() * 1000; assert.ok(marca);
  assert.strictEqual(await trinco.dono(p), null);
  escrever(p, { pid: morto, porta: 1, inicio, marca }); assert.strictEqual(await trinco.dono(p), null, 'processo que já não existe');
  escrever(p, { pid: process.pid, porta: 1, inicio: inicio - 1e6, marca: 'outra hora' }); assert.strictEqual(await trinco.dono(p), null, 'pid reutilizado');
  escrever(p, { pid: process.pid, porta: 1, inicio, marca: WIN ? null : marca }); assert.strictEqual((await trinco.dono(p)).pid, process.pid);
  await assert.rejects(trinco.obter(p, 2, { prazo: 300 }), (e) => e.code === 'EM_USO' && e.message.includes(String(process.pid)));
  escrever(p, 'lixo'); fs.utimesSync(path.join(p, trinco.NOME), 1, 1); const largar = await trinco.obter(p, 2); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(p, trinco.NOME))).porta, 2);
  largar(); assert.deepStrictEqual(fs.readdirSync(p), []);
  // Nunca tira o de outro
  const l2 = await trinco.obter(p, 2); escrever(p, 'de outro'); l2(); assert.ok(fs.existsSync(path.join(p, trinco.NOME)));
});
test('trinco: um processo vivo que não se consegue identificar prende, e a mensagem diz como sair', async () => {
  const p = path.join(tmp, 'incerto'), t = { pid: process.pid, porta: 4321, inicio: Date.now(), marca: 'x' }, sem = { marca: () => null, quem: async () => ({ tipo: 'livre' }) }; escrever(p, t);
  const d = await trinco.dono(p, sem); assert.strictEqual(d.pid, process.pid); assert.strictEqual(d.incerto, true);
  await assert.rejects(trinco.obter(p, 2, { prazo: 200, ...sem }), (e) => e.code === 'EM_USO' && e.message.includes(path.join(p, trinco.NOME)) && /não foi possível confirmar/.test(e.message) && /apague o ficheiro/.test(e.message));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(p, trinco.NOME))), t, 'fica como estava');
  escrever(p, { ...t, marca: null }); assert.strictEqual((await trinco.dono(p, { ...sem, marca: () => 'Sat Jan  2 10:00:00 2027' })).incerto, true, 'guardado sem marca'); assert.strictEqual(await trinco.dono(p, { ...sem, vivo: () => false }), null);
});
test('trinco: um de antes de o computador ter sido ligado está abandonado; a instância que responde ou que se reconhece nunca o perde', async () => {
  const p = path.join(tmp, 'reinicio'), arranque = Date.now() - 3600000, MIN = 60000, sem = { marca: () => null, quem: async () => ({ tipo: 'livre' }), ligado: () => arranque }, t = { pid: process.pid, porta: 4321, marca: 'x' };
  for (const [inicio, marca, preso] of [[arranque - 10 * MIN, 'x', false], [arranque - 10 * MIN, null, false], [arranque - 2 * MIN, 'x', true], [arranque + MIN, 'x', true], [Date.now() + 1e9, 'x', true], [undefined, 'x', true]]) { escrever(p, { ...t, inicio, marca }); const d = await trinco.dono(p, sem); assert.strictEqual(d && d.incerto, preso || null, `${inicio} ${marca}`); }
  // Relógio acertado para a frente ou para trás: uma instância viva parece mais antiga do que o computador
  escrever(p, { ...t, inicio: 1 }); const responde = { ...sem, quem: async () => ({ tipo: 'nossa', pid: process.pid }) }; assert.strictEqual((await trinco.dono(p, responde)).responde, true); await assert.rejects(trinco.obter(p, 2, { prazo: 200, ...responde }), { code: 'EM_USO' });
  assert.strictEqual((await trinco.dono(p, { ...sem, marca: () => 'x' })).pid, process.pid, 'a marca é a dela');
  (await trinco.obter(p, 2, { prazo: 200, ...sem }))(); assert.ok(!fs.existsSync(path.join(p, trinco.NOME)));
  // Com o arranque verdadeiro desta máquina
  const { ligado, ...real } = sem; escrever(p, { ...t, inicio: Date.now() - os.uptime() * 1000 - 3600000 }); assert.strictEqual(await trinco.dono(p, real), null); escrever(p, { ...t, inicio: Date.now() }); assert.strictEqual((await trinco.dono(p, real)).incerto, true);
});
test('launcher: a pasta de dados que cria é só desta pessoa; uma que já existe não muda', { skip: WIN, timeout: 60000 }, async () => {
  for (const [nome, existe, modo] of [['nova', false, 0o700], ['velha', true, 0o755]]) {
    const dados = path.join(tmp, `modo-${nome}`, 'Auditorias'), porta = await portaLivre(); if (existe) { fs.mkdirSync(dados, { recursive: true }); fs.chmodSync(dados, 0o755); }
    const r = await launcher(porta, dados); assert.strictEqual(r.codigo, 0, r.texto); await aberta(porta); assert.strictEqual(fs.statSync(dados).mode & 0o777, modo, nome); await launcher(porta, dados, '--parar');
  }
  const solta = path.join(tmp, 'modo-trinco', 'x'); (await trinco.obter(solta, 1))(); assert.strictEqual(fs.statSync(solta).mode & 0o777, 0o700);
});
test('instalar: com CHROME_PATH definida, prova esse browser e não outro; se não abrir, di-lo e não dá a instalação por boa', async () => {
  const { instalar } = require('../scripts/instalar'), correr = async (caminho, abre) => { const r = { ditos: '', provados: [], atalhos: 0 }; r.codigo = await instalar({ env: { CHROME_PATH: caminho }, plataforma: 'linux', chromium: () => true, sistema: () => ['/Apps/Chrome'], atalho: () => { r.atalhos++; return true; }, gravar: (c) => { r.escolhido = c; }, avisar: (t) => { r.ditos += `${t}\n`; }, provar: async (c) => { r.provados.push(c); return abre.includes(c) ? null : 'rebentou'; } }); return r; };
  const bom = await correr(process.execPath, [process.execPath, undefined]); assert.strictEqual(bom.codigo, 0); assert.deepStrictEqual(bom.provados, [process.execPath]); assert.strictEqual(bom.escolhido, process.execPath);
  for (const [c, re] of [[process.execPath, /rebentou/], ['/nao/existe/chrome', /não existe/]]) { const mau = await correr(c, [undefined, '/Apps/Chrome']); assert.strictEqual(mau.codigo, 1); assert.strictEqual(mau.atalhos, 0); assert.strictEqual(mau.escolhido, undefined); assert.match(mau.ditos, /CHROME_PATH não abre/); assert.match(mau.ditos, re); assert.ok(mau.ditos.includes(c)); assert.match(mau.ditos, /Corrija-a ou apague-a/); }
});
test('trinco: espera pela instância que está a fechar', async () => {
  const p = path.join(tmp, 'a-fechar'); escrever(p, { pid: process.pid, porta: 1, inicio: 0, marca: 'x' }); let vivo = true; setTimeout(() => { vivo = false; }, 500);
  const t0 = Date.now(), largar = await trinco.obter(p, 2, { marca: () => 'x', vivo: () => vivo, quem: async () => ({ tipo: 'livre' }) }); assert.ok(Date.now() - t0 >= 400); largar();
});
test('trinco: de vários arranques ao mesmo tempo sobre um abandonado, só um fica com a pasta', { timeout: 60000 }, async () => {
  const p = path.join(tmp, 'corrida'); escrever(p, { pid: spawnSync(process.execPath, ['-e', '']).pid, porta: 1, inicio: 0, marca: 'x' });
  const codigo = `const t=require(${JSON.stringify(path.join(RAIZ, 'src/interface/trinco'))});t.obter(${JSON.stringify(p)},1,{prazo:1500}).then(()=>{console.log('fiquei');setTimeout(()=>process.exit(),5000)},(e)=>console.log(e.code))`;
  const r = await Promise.all([1, 2, 3, 4, 5].map(() => new Promise((ok) => { const f = spawn(process.execPath, ['-e', codigo]); let o = ''; f.stdout.on('data', (d) => { o += d; }); f.on('close', () => ok(o.trim())); })));
  assert.deepStrictEqual(r.sort(), ['EM_USO', 'EM_USO', 'EM_USO', 'EM_USO', 'fiquei']); assert.deepStrictEqual(fs.readdirSync(p), []);
});

// ---------- launcher, com uma cópia da ferramenta e um bin/auditar.js falso
const app = path.join(tmp, 'app 100%');
for (const d of ['src', 'site', 'package.json', 'bin/interface.js', 'bin/iniciar.js']) fs.cpSync(path.join(RAIZ, d), path.join(app, d), { recursive: true });
fs.symlinkSync(fs.realpathSync(path.join(RAIZ, 'node_modules')), path.join(app, 'node_modules'), 'junction');
fs.writeFileSync(path.join(app, 'bin/auditar.js'), 'setTimeout(()=>{},60000)');
const launcher = (porta, dados, ...a) => new Promise((ok) => { const f = spawn(process.execPath, [path.join(app, 'bin/iniciar.js'), '--sem-browser', ...a], { env: { ...process.env, AUDITORIA_PORTA: String(porta), AUDITORIA_DADOS: dados } }); let texto = ''; for (const s of [f.stdout, f.stderr]) s.on('data', (d) => { texto += d; }); f.on('close', (codigo) => ok({ codigo, texto })); });
const aberta = async (porta) => { const e = await estado(porta); if (e.pid) vivos.push(e.pid); return e; };

test('duas instâncias nunca usam a mesma pasta de dados, e uma que morreu não impede a seguinte', { timeout: 90000 }, async () => {
  const dados = path.join(tmp, 'dados-a'), [a, b] = [await portaLivre(), await portaLivre()];
  assert.strictEqual((await launcher(a, dados)).codigo, 0); const um = await aberta(a); assert.strictEqual(um.tipo, 'nossa');
  const { dados: r } = await pedir(a, 'POST', '/api/auditorias', { corpo: { urls: ['https://a.exemplo/'] } }), meta = () => JSON.parse(fs.readFileSync(path.join(dados, r.id, 'auditoria.json'))).estado;
  // Noutra porta, diretamente: recusa, e a auditoria da primeira continua em curso
  const f = spawnSync(process.execPath, [path.join(app, 'bin/interface.js')], { env: { ...process.env, AUDITORIA_PORTA: String(b), AUDITORIA_DADOS: dados }, encoding: 'utf8', timeout: 30000 });
  assert.strictEqual(f.status, 1); assert.match(f.stderr, new RegExp(`já está a ser usada.*:${a}/`)); assert.strictEqual(meta(), 'em-curso');
  // Pelo launcher: mostra a que já está aberta
  const l = await launcher(b, dados); assert.strictEqual(l.codigo, 0); assert.match(l.texto, new RegExp(`já está aberta em http://127\\.0\\.0\\.1:${a}/`)); assert.strictEqual((await estado(b)).tipo, 'livre'); assert.strictEqual(meta(), 'em-curso');
  // Morta sem aviso: o trinco fica, mas não prende
  process.kill(um.pid, 'SIGKILL'); await ate(async () => (await estado(a)).tipo === 'livre'); assert.ok(fs.existsSync(path.join(dados, trinco.NOME)));
  assert.strictEqual((await launcher(b, dados)).codigo, 0); assert.strictEqual((await aberta(b)).tipo, 'nossa'); assert.strictEqual(meta(), 'interrompida');
  // Fechar e abrir logo a seguir: espera que a anterior acabe
  assert.match((await launcher(b, dados, '--parar')).texto, /fechada/); const de = await launcher(b, dados); assert.strictEqual(de.codigo, 0, de.texto); await aberta(b); assert.strictEqual((await launcher(b, dados, '--parar')).codigo, 0);
});

// Um servidor como o de uma versão anterior
function antigo({ trabalho = null, recusa = false } = {}) {
  const s = { pedidos: [] }; s.srv = http.createServer((q, r) => { s.pedidos.push(`${q.method} ${q.url}`); q.resume();
    const enviar = (c, o) => { r.writeHead(c, { 'Content-Type': 'application/json', Connection: 'close' }); r.end(JSON.stringify(o)); };
    if (q.url === '/api/identidade') return enviar(200, { app: 'auditoria-wcag', versao: '0.0.1', pid: 1 });
    if (q.url === '/api/estado') return enviar(200, { trabalho });
    if (q.url === '/api/encerrar') { if (recusa) return enviar(409, { erro: 'em curso' }); enviar(200, { ok: true }); s.srv.close(); return; }
    enviar(404, {}); });
  servidores.push(s.srv); return new Promise((ok) => s.srv.listen(0, '127.0.0.1', () => { s.porta = s.srv.address().port; ok(s); }));
}
test('launcher: uma versão diferente fecha-se e abre-se a nova, mas nunca com uma auditoria em curso', { timeout: 60000 }, async () => {
  const s = await antigo(), dados = path.join(tmp, 'dados-v'), r = await launcher(s.porta, dados);
  assert.strictEqual(r.codigo, 0, r.texto); assert.match(r.texto, /Fechada a versão 0\.0\.1/); assert.strictEqual((await aberta(s.porta)).versao, VERSAO); await launcher(s.porta, dados, '--parar');
  for (const [o, fechou] of [[{ trabalho: { id: 'x' } }, false], [{ recusa: true }, true]]) {
    const t = await antigo(o), x = await launcher(t.porta, dados); assert.strictEqual(x.codigo, 0); assert.match(x.texto, /Ainda está aberta a versão 0\.0\.1/); assert.strictEqual((await estado(t.porta)).versao, '0.0.1');
    assert.strictEqual(t.pedidos.includes('POST /api/encerrar'), fechou); t.srv.close();
  }
});
test('launcher: distingue a ferramenta que não responde de outro programa na porta', { timeout: 90000 }, async () => {
  const mudo = net.createServer((c) => { c.on('error', () => {}); vivosTcp.add(c); }), vivosTcp = new Set(); await new Promise((ok) => mudo.listen(0, '127.0.0.1', ok)); const porta = mudo.address().port, dados = path.join(tmp, 'dados-m');
  try {
    escrever(dados, { pid: process.pid, porta, inicio: Date.now() - process.uptime() * 1000, marca: WIN ? null : trinco.arranque(process.pid) });
    const nossa = await launcher(porta, dados); assert.strictEqual(nossa.codigo, 1); assert.match(nossa.texto, /aberta mas não responde/); assert.ok(nossa.texto.includes(`processo ${process.pid}`));
    fs.rmSync(path.join(dados, trinco.NOME)); const alheia = await launcher(porta, dados); assert.strictEqual(alheia.codigo, 1); assert.match(alheia.texto, /não parece ser a ferramenta/);
  } finally { for (const c of vivosTcp) c.destroy(); mudo.close(); }
  const outro = http.createServer((q, r) => r.end('olá')); servidores.push(outro); await new Promise((ok) => outro.listen(0, '127.0.0.1', ok));
  const r = await launcher(outro.address().port, dados); assert.strictEqual(r.codigo, 1); assert.match(r.texto, /ocupada por outro programa/); outro.close();
});

// ---------- Linux: abrir e avisar
test('linux: se o browser não abrir, o endereço aparece numa janela e na consola', async () => {
  const { abrirOuMostrar } = require('../src/interface/abrir'), url = 'http://127.0.0.1:4787/';
  const correr = async (existem) => { const usados = [], ditos = []; const abriu = await abrirOuMostrar(url, { escrever: (t) => ditos.push(t), tentar: async (c, a) => { usados.push(c); if (c !== 'xdg-open' && c !== 'gio') assert.ok(a.some((x) => x.includes(url))); return existem.includes(c); } }); return { abriu, usados, ditos: ditos.join('') }; };
  assert.deepStrictEqual(await correr(['xdg-open']), { abriu: true, usados: ['xdg-open'], ditos: '' });
  for (const [existem, usados] of [[['zenity'], ['xdg-open', 'gio', 'zenity']], [['notify-send'], ['xdg-open', 'gio', 'zenity', 'kdialog', 'notify-send']], [[], ['xdg-open', 'gio', 'zenity', 'kdialog', 'notify-send']]]) { const r = await correr(existem); assert.strictEqual(r.abriu, false); assert.deepStrictEqual(r.usados, usados); assert.ok(r.ditos.includes(url)); }
});
test('linux: um programa que não termina nem larga a saída não prende o launcher', { skip: WIN, timeout: 20000 }, () => {
  const d = path.join(tmp, 'preso'), marca = path.join(d, 'pid'); guiao(d, 'xdg-open', `echo $$ > "${marca}"\nexec sleep 30`); guiao(d, 'mau', 'exit 3');
  const codigo = `const {lancar}=require(${JSON.stringify(path.join(RAIZ, 'src/interface/abrir'))});(async()=>console.log(JSON.stringify([await lancar('xdg-open',['x'],700),await lancar('mau',[]),await lancar('nao-existe-mesmo',[])])))()`, t0 = Date.now();
  const r = spawnSync(process.execPath, ['-e', codigo], { env: { ...process.env, PATH: `${d}:${process.env.PATH}` }, encoding: 'utf8', timeout: 15000 }); vivos.push(Number(fs.readFileSync(marca, 'utf8')));
  assert.strictEqual(r.status, 0, r.stderr); assert.deepStrictEqual(JSON.parse(r.stdout), [true, false, false]); assert.ok(Date.now() - t0 < 10000);
});

// ---------- Linux: atalho
test('linux: o atalho escapa o que a especificação manda e volta a ler-se igual', { skip: WIN }, () => {
  const { conteudoLinux, lerExec } = require('../scripts/instalar-atalho');
  const campo = (t, c) => new RegExp(`^${c}=(.*)$`, 'm').exec(t)[1];
  const simples = conteudoLinux({ node: '/usr/bin/node', raiz: '/home/zé/Ferramentas 100%' }).texto;
  assert.strictEqual(campo(simples, 'Exec'), '"/bin/sh" "/home/zé/Ferramentas 100%%/scripts/linux/iniciar.sh" "/usr/bin/node" "/home/zé/Ferramentas 100%%/bin/iniciar.js"');
  assert.strictEqual(campo(simples, 'Icon'), '/home/zé/Ferramentas 100%/scripts/linux/icone.svg'); assert.ok(fs.existsSync(path.join(RAIZ, 'scripts/linux/icone.svg')));
  // Dois níveis: o $ leva uma barra por estar entre aspas, e a barra escreve-se a dobrar por estar num valor
  const dificil = conteudoLinux({ node: '/a$b`c"d\\e%f/node', raiz: '/r' }); assert.ok(campo(dificil.texto, 'Exec').includes('"/a\\\\$b\\\\`c\\\\"d\\\\\\\\e%%f/node"')); assert.deepStrictEqual(lerExec(campo(dificil.texto, 'Exec')), dificil.comando);
  assert.throws(() => conteudoLinux({ raiz: '/a\nExec=mau' }), /carácter/);
});
test('linux: o atalho do ambiente de trabalho só se cria numa pasta que exista', () => {
  const { ambienteLinux } = require('../scripts/instalar-atalho'), casa = path.join(tmp, 'casa'), area = path.join(casa, 'Área de Trabalho'); fs.mkdirSync(casa);
  assert.strictEqual(ambienteLinux(casa, () => null), null); assert.strictEqual(ambienteLinux(casa, () => casa), null, 'sem ambiente de trabalho, o xdg-user-dir responde com a pasta pessoal'); assert.strictEqual(ambienteLinux(casa, () => area), null);
  fs.mkdirSync(area); assert.strictEqual(ambienteLinux(casa, () => area), area);
});
test('linux: se o Node.js mudou de sítio, o atalho diz o que fazer', { skip: WIN }, () => {
  const d = path.join(tmp, 'avisos'), dito = path.join(d, 'dito'); guiao(d, 'zenity', `printf '%s\\n' "$@" > "${dito}"`);
  const sh = path.join(RAIZ, 'scripts/linux/iniciar.sh'), alvo = path.join(tmp, 'ola é.js'); fs.writeFileSync(alvo, 'console.log("abriu")'); const correr = (no) => spawnSync('/bin/sh', [sh, no, alvo], { encoding: 'utf8', env: { ...process.env, PATH: `${d}:${process.env.PATH}` } });
  assert.strictEqual(correr(process.execPath).stdout.trim(), 'abriu'); assert.ok(!fs.existsSync(dito));
  const r = correr('/nao/existe/node'); assert.strictEqual(r.status, 1); assert.match(r.stderr, /npm run atalho/); assert.match(fs.readFileSync(dito, 'utf8'), /--text=O Node\.js mudou de sítio.*npm run atalho/);
});
test('linux: cria sempre o atalho do menu', { skip: process.platform !== 'linux' }, () => {
  const casa = path.join(tmp, 'casa-linux'); fs.mkdirSync(casa); const env = { ...process.env, HOME: casa }; delete env.XDG_DATA_HOME; delete env.XDG_CONFIG_HOME;
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'scripts/instalar-atalho.js')], { env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(casa, '.local/share/applications/auditoria-wcag.desktop'))); assert.ok(!fs.existsSync(path.join(casa, 'Desktop'))); assert.match(r.stdout, /menu de aplicações/);
});

// ---------- verificar
test('verificar: uma linha por verificação, e código 1 só se faltar algo essencial', async () => {
  const V = require('../scripts/verificar'), correr = async (...provas) => { const l = []; return { codigo: await V.verificar({ provas: provas.map((p) => () => p), escrever: (t) => l.push(t) }), l }; };
  const a = await correr(['OK', 'a'], ['AVISO', 'b', 'faça c']); assert.strictEqual(a.codigo, 0); assert.deepStrictEqual(a.l.slice(1, 3), ['OK     a', 'AVISO  b. faça c']);
  assert.strictEqual((await correr(['OK', 'a'], ['FALTA', 'b'])).codigo, 1); assert.strictEqual(await V.verificar({ provas: [() => { throw new Error('x'); }], escrever: () => {} }), 1);
  assert.strictEqual(V.node('18.20.0')[0], 'FALTA'); assert.strictEqual(V.node('20.0.0')[0], 'OK');
  assert.strictEqual(V.espaco(tmp, () => 1e8)[0], 'FALTA'); assert.strictEqual(V.espaco(tmp, () => 1e9)[0], 'AVISO'); assert.strictEqual(V.espaco(tmp, () => 1e11)[0], 'OK'); assert.strictEqual(V.espaco(path.join(tmp, 'x', 'y'))[1].startsWith('Espaço livre'), true);
  assert.strictEqual(V.ecra({})[0], 'AVISO'); assert.strictEqual(V.ecra({ WAYLAND_DISPLAY: 'w' })[0], 'OK');
  assert.strictEqual(V.voiceover({ disponivel: true })[0], 'OK'); for (const falta of ['preparar', 'permissao', 'teclas']) assert.strictEqual(V.voiceover({ disponivel: false, falta, motivo: 'm' })[0], 'AVISO');
  const falso = (erro) => ({ chromeDisponivel: () => undefined, provar: async () => erro, faltamBibliotecas: C.faltamBibliotecas }); assert.strictEqual((await V.browser({ chrome: falso(null) }))[0], 'OK');
  const libs = await V.browser({ chrome: falso('Host system is missing dependencies'), plataforma: 'linux' }); assert.strictEqual(libs[0], 'FALTA'); assert.match(libs[2], /npx playwright install-deps chromium/);
});
test('verificar: pasta de dados e porta, sem criar nada', async () => {
  const V = require('../scripts/verificar'), nova = path.join(tmp, 'por-criar', 'dados'); assert.strictEqual(V.escrita(nova)[0], 'OK'); assert.ok(!fs.existsSync(path.dirname(nova)));
  if (!WIN && process.getuid() !== 0) { const f = path.join(tmp, 'fechada'); fs.mkdirSync(f, { mode: 0o500 }); assert.strictEqual(V.escrita(path.join(f, 'dados'))[0], 'FALTA'); }
  const ficheiro = path.join(tmp, 'ficheiro'); fs.writeFileSync(ficheiro, 'x'); assert.strictEqual(V.escrita(ficheiro)[0], 'FALTA');
  const p = await portaLivre(); assert.strictEqual((await V.porta(p))[0], 'OK');
  const s = await antigo(); assert.strictEqual((await V.porta(s.porta))[0], 'AVISO'); assert.strictEqual((await V.porta(s.porta, '0.0.1'))[0], 'OK'); s.srv.close();
  const o = http.createServer((q, r) => r.end('x')); servidores.push(o); await new Promise((ok) => o.listen(0, '127.0.0.1', ok)); assert.strictEqual((await V.porta(o.address().port))[0], 'FALTA'); o.close();
});
