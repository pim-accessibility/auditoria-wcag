'use strict';
// Auditoria que para a meio: o que já foi analisado fica guardado e dá um relatório que diz o que falta. Com processos reais, browser e servidores locais.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const net = require('net');
const { spawn, spawnSync } = require('child_process');
const { chromeDisponivel } = require('../src/chrome');
const { analisarPaginas, gravarLote, lerLotes, args, dataLocal } = require('../bin/auditar');
const RAIZ = path.join(__dirname, '..'), CLI = path.join(RAIZ, 'bin/auditar.js'), WIN = process.platform === 'win32', chrome = chromeDisponivel();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recuperar-')); after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ate = async (fn, ms, erro) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error(typeof erro === 'function' ? erro() : erro); };
const fim = (f) => new Promise((ok) => (f.exitCode !== null || f.signalCode ? ok(f.exitCode) : f.on('exit', ok)));
const ler = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const doc = (corpo) => `<!doctype html><html lang="pt"><title>Página</title><body><main><h1>Página de teste</h1>${corpo}</main></body></html>`;
const ouvir = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));

test('uma auditoria morta a meio dá o relatório das páginas já analisadas, com as outras como não analisadas', { skip: WIN, timeout: 240000 }, async () => {
  // As páginas 3 e 4 nunca respondem: a auditoria está de certeza a meio quando é morta
  const srv = http.createServer((q, r) => { if (/^\/[34]/.test(q.url)) return; r.writeHead(200, { 'content-type': 'text/html' }).end(doc('<img src="data:," width="40" height="40"><p style="color:#bbb">Texto com pouco contraste</p>')); });
  const base = await ouvir(srv), dir = path.join(tmp, 'morta'); let out = '', f = null;
  try {
    f = spawn(process.execPath, [CLI, ...[1, 2, 3, 4].flatMap((n) => ['--url', `${base}/${n}`]), '--idioma', 'pt', '--projeto', 'Teste', '--paralelo', '1', '--sem-leitor', '--saida', dir, ...(chrome ? ['--chrome', chrome] : [])]);
    for (const s of [f.stdout, f.stderr]) s.on('data', (d) => { out += d; });
    await ate(() => /\[2\/4\][^\n]*resultados \(/.test(out), 150000, () => `a segunda página não acabou: ${out}`);
    await ate(() => fs.existsSync(path.join(dir, 'parcial.json')) && ler(dir, 'parcial.json').porPagina.length === 2, 5000, 'parcial.json em falta');
    f.kill('SIGKILL'); await fim(f); assert.ok(!fs.existsSync(path.join(dir, 'resultados.json')));
    const fecha = ler(dir, 'parcial.json').fecha;
    // Sem bloquear este processo: é ele que serve as páginas para as capturas
    out = ''; f = spawn(process.execPath, [CLI, '--recuperar', dir, '--formatos', 'html,xlsx', ...(chrome ? ['--chrome', chrome] : [])]); for (const s of [f.stdout, f.stderr]) s.on('data', (d) => { out += d; });
    assert.strictEqual(await fim(f), 0, out);
    const d = ler(dir, 'resultados.json'); assert.deepStrictEqual(d.resumen.incompleta.paginas, [2, 3]); assert.deepStrictEqual(d.paginas.map((p) => (p.falha || {}).codigo), [undefined, undefined, 'interrompida', 'interrompida']);
    assert.strictEqual(d.fecha, fecha, 'a data é a da análise'); assert.ok(d.patrones.some((g) => g.criterios.includes('1.1.1')), 'os problemas das páginas analisadas');
    const h = fs.readFileSync(path.join(dir, 'informe-pt.html'), 'utf8'); assert.match(h.slice(0, h.indexOf('</header>')), /id="incompleta"[\s\S]*Páginas não analisadas/); assert.match(h, /A auditoria parou antes de analisar esta página\./); assert.doesNotMatch(h, /undefined/);
    assert.ok(fs.existsSync(path.join(dir, 'informe-pt.xlsx')) && fs.existsSync(path.join(dir, 'validacao.json')) && fs.readdirSync(path.join(dir, 'evidencias')).some((x) => /\.jpg$/.test(x)));
    assert.deepStrictEqual(fs.readdirSync(dir).filter((x) => /parcial|\.tmp$/.test(x)), [], 'só se apaga depois de haver relatório');
    // Fica uma auditoria como as outras
    const g = spawnSync(process.execPath, [CLI, '--regenerar', path.join(dir, 'resultados.json'), '--idioma', 'es', '--formatos', 'html'], { encoding: 'utf8', timeout: 60000 }); assert.strictEqual(g.status, 0, g.stderr); assert.match(fs.readFileSync(path.join(dir, 'informe-es.html'), 'utf8'), /La auditoría se detuvo antes de analizar esta página\./);
  } finally { if (f) f.kill('SIGKILL'); srv.closeAllConnections(); srv.close(); }
});
test('parou depois de consolidar: a leitura do VoiceOver já feita não se perde; o que já não se pode abrir fica sem captura, com o motivo', { timeout: 90000 }, async () => {
  const dir = path.join(tmp, 'tarde'), fecha = '2027-01-02 09:30 (UTC+01:00)', url = 'http://127.0.0.1:9/a.html', regra = { pagina: 0, herramienta: 'axe', regla: 'axe:image-alt', codigoRegla: 'image-alt', nombreRegla: 'image-alt', version: 'v', act: null, criteriosPropios: ['1.1.1'], veredicto: 'fallo', mensaje: 'm', elemento: { selector: null, html: '<img src="a">', xpath: '/html[1]/body[1]/img[1]' } };
  const porPagina = [{ indice: 0, qw: { resultados: [], correctos: [], ejecucion: [{ pagina: 0, herramienta: 'qualweb', regla: 'qualweb:x', act: null, criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }] }, nav: { resultados: [regra], correctos: [], ejecucion: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [] } }];
  const correr = async (nome, comBrutos) => {
    const d = `${dir}-${nome}`; fs.mkdirSync(d); gravarLote(d, { lote: { k: 1, n: 1 }, idioma: 'pt', proyecto: 'P', fecha, versiones: { herramienta: '0.0.1' }, base: 'http://127.0.0.1:9/', emFalta: [{ caminho: '/estilo.css', pagina: '/a.html' }], comVoiceover: true, semCapturas: [0], paginas: [{ indice: 0, nombre: 'a.html', url, mostrar: 'a.html' }], porPagina }, 'parcial.json');
    if (comBrutos) fs.writeFileSync(path.join(d, 'brutos.json'), JSON.stringify({ fecha: comBrutos, base: null, porPagina, nvda: null, voiceover: { version: '1', erro: null, paginas: [{ url: 'a.html', erro: null, cortado: false, lectura: [{ frase: 'frase lida', indicio: null }], tabulacion: [], titulos: [] }] } }));
    const f = spawn(process.execPath, [CLI, '--recuperar', d, '--formatos', 'html', ...(chrome ? ['--chrome', chrome] : [])]); let out = ''; for (const s of [f.stdout, f.stderr]) s.on('data', (x) => { out += x; }); assert.strictEqual(await fim(f), 0, out); return d;
  };
  const a = await correr('com', fecha); assert.strictEqual(ler(a, 'brutos.json').voiceover.paginas[0].lectura[0].frase, 'frase lida'); assert.strictEqual(ler(a, 'resultados.json').versiones.herramienta, '0.0.1');
  const i = Object.values(ler(a, 'evidencias', 'indice.json')); assert.ok(i.length); for (const x of i) { assert.strictEqual(x.archivo, null); assert.match(x.motivo, /parou antes desta captura/); }
  assert.match(fs.readFileSync(path.join(a, 'informe-pt.html'), 'utf8'), /estilo\.css/, 'os ficheiros em falta continuam a ser ditos');
  // brutos.json de outra auditoria na mesma pasta não se mistura; a leitura por fazer é dita
  const b = await correr('outra', '2020-01-01 10:00'); assert.deepStrictEqual(ler(b, 'brutos.json').voiceover.paginas, []); assert.match(ler(b, 'brutos.json').voiceover.erro, /parou antes de terminar a leitura/);
});
test('recuperações seguidas: as capturas que já existiam nunca se perdem, mesmo com brutos.json mais recente', { timeout: 120000 }, async () => {
  const dir = path.join(tmp, 'duas-vezes'), fecha = '2027-01-02 09:30 (UTC+01:00)'; fs.mkdirSync(path.join(dir, 'evidencias'), { recursive: true });
  const img = (pagina, n) => ({ pagina, herramienta: 'axe', regla: 'axe:image-alt', codigoRegla: 'image-alt', nombreRegla: 'image-alt', version: 'v', act: null, criteriosPropios: ['1.1.1'], veredicto: 'fallo', mensaje: 'm', elemento: { selector: null, html: `<img src="${n}">`, xpath: `/html[1]/body[1]/img[${n}]` } });
  const porPagina = [{ indice: 0, qw: { resultados: [], correctos: [], ejecucion: [{ pagina: 0, herramienta: 'qualweb', regla: 'qualweb:x', act: null, criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }] }, nav: { resultados: [img(0, 1), img(0, 2)], correctos: [], ejecucion: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [] } }];
  gravarLote(dir, { lote: { k: 1, n: 1 }, idioma: 'pt', proyecto: 'P', fecha, versiones: { herramienta: '0.0.1' }, base: null, semCapturas: [0], paginas: [{ indice: 0, nombre: 'a', url: 'http://127.0.0.1:9/a' }], porPagina }, 'parcial.json'); const parcial = fs.readFileSync(path.join(dir, 'parcial.json'));
  // Como ficou quando parou nos relatórios: consolidada e com as capturas tiradas ainda com sessão. «indice.json» é mais antigo do que «brutos.json»
  fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ fecha, base: null, porPagina, nvda: null, voiceover: null }));
  const correr = async () => { const f = spawn(process.execPath, [CLI, '--recuperar', dir, '--formatos', 'html', ...(chrome ? ['--chrome', chrome] : [])]); let out = ''; for (const s of [f.stdout, f.stderr]) s.on('data', (x) => { out += x; }); assert.strictEqual(await fim(f), 0, out); };
  await correr(); const claves = Object.keys(ler(dir, 'evidencias', 'indice.json')); assert.strictEqual(claves.length, 2);
  // Uma captura existe; a outra está no índice, mas o ficheiro desapareceu
  const JPG = 'evidencias/p01-0002.jpg'; fs.writeFileSync(path.join(dir, JPG), 'imagem da área privada');
  fs.writeFileSync(path.join(dir, 'evidencias', 'indice.json'), JSON.stringify({ [claves[0]]: { pagina: 0, archivo: JPG }, [claves[1]]: { pagina: 0, archivo: 'evidencias/p01-0001.jpg' } })); fs.utimesSync(path.join(dir, 'evidencias', 'indice.json'), 1, 1);
  for (const vez of [1, 2]) {
    fs.writeFileSync(path.join(dir, 'parcial.json'), parcial); await correr(); const i = ler(dir, 'evidencias', 'indice.json');
    assert.strictEqual(i[claves[0]].archivo, JPG, `recuperação ${vez}`); assert.strictEqual(i[claves[1]].archivo, null); assert.strictEqual(fs.readFileSync(path.join(dir, JPG), 'utf8'), 'imagem da área privada'); assert.ok(fs.readFileSync(path.join(dir, 'informe-pt.html'), 'utf8').includes(JPG));
  }
  // O motivo que já se sabia também se conserva
  const indice = path.join(dir, 'evidencias', 'indice.json'), repor = (brutos, mais = {}) => { fs.writeFileSync(path.join(dir, 'parcial.json'), JSON.stringify({ ...JSON.parse(parcial), ...mais })); fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ porPagina, nvda: null, voiceover: null, ...brutos })); };
  const comMotivo = () => fs.writeFileSync(indice, JSON.stringify({ [claves[0]]: { pagina: 0, archivo: JPG }, [claves[1]]: { pagina: 0, archivo: null, motivo: 'elemento não visível' } }));
  for (const vez of [1, 2]) { if (vez === 1) comMotivo(); repor({ fecha }); await correr(); assert.strictEqual(ler(indice)[claves[1]].motivo, 'elemento não visível', `motivo, recuperação ${vez}`); }
  // No mesmo minuto, é o identificador que diz de quem é; brutos.json sem ele ainda se reconhece pela data
  for (const [brutos, nossa] of [[{ id: 'a', fecha }, true], [{ fecha }, true], [{ id: 'b', fecha }, false]]) { comMotivo(); repor(brutos, { id: 'a' }); await correr(); assert.strictEqual(ler(indice)[claves[0]].archivo, nossa ? JPG : null, JSON.stringify(brutos)); assert.strictEqual(ler(dir, 'brutos.json').id, 'a'); }
  // Também sem capturas: o índice de outra auditoria não fica a parecer desta
  comMotivo(); repor({ id: 'b', fecha }, { id: 'a', semEvidencias: true }); await correr(); assert.deepStrictEqual(ler(indice), {}); assert.ok(!fs.readFileSync(path.join(dir, 'informe-pt.html'), 'utf8').includes(JPG)); assert.ok(fs.existsSync(path.join(dir, JPG)), 'a imagem não se apaga');
  // O índice de outra auditoria na mesma pasta não passa por ser desta
  fs.writeFileSync(path.join(dir, 'parcial.json'), parcial); fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ fecha: '2020-01-01 10:00', porPagina })); await correr(); assert.ok(Object.values(ler(dir, 'evidencias', 'indice.json')).every((x) => x.archivo === null));
});
test('morta a meio das capturas: as já feitas ficam no índice e no relatório, e as outras dizem que a auditoria parou', { skip: WIN, timeout: 240000 }, async () => {
  // Durante as capturas, a segunda página deixa de responder: a primeira acaba e a auditoria está de certeza a meio
  const dir = path.join(tmp, 'meio-capturas'), brutos = path.join(dir, 'brutos.json'), IND = path.join(dir, 'evidencias', 'indice.json'), CORPO = { '/1': '<img src="data:," width="40" height="40">', '/2': '<p><input type="text"></p>' }; let pedidos = 0, out = '', f = null;
  const srv = http.createServer((q, r) => { pedidos++; if (q.url === '/2' && fs.existsSync(brutos)) return; r.writeHead(200, { 'content-type': 'text/html' }).end(doc(CORPO[q.url] || '')); }), base = await ouvir(srv);
  const lancar = (...a) => { out = ''; f = spawn(process.execPath, [CLI, ...a, ...(chrome ? ['--chrome', chrome] : [])]); for (const s of [f.stdout, f.stderr]) s.on('data', (d) => { out += d; }); };
  const indice = () => { try { return Object.values(ler(IND)); } catch (e) { return []; } };
  try {
    lancar('--url', `${base}/1`, '--url', `${base}/2`, '--idioma', 'pt', '--projeto', 'Teste', '--paralelo', '2', '--sem-leitor', '--formatos', 'html', '--saida', dir);
    await ate(() => fs.existsSync(brutos) || f.exitCode !== null, 150000, () => `não consolidou: ${out}`);
    await ate(() => indice().some((x) => x.pagina === 0 && x.archivo), 25000, 'as capturas da primeira página não ficaram no índice'); f.kill('SIGKILL'); await fim(f);
    const meio = indice(), feitas = meio.filter((x) => x.archivo).map((x) => x.archivo).sort(); assert.ok(meio.some((x) => x.pagina === 1)); for (const x of meio.filter((y) => y.pagina === 1)) { assert.strictEqual(x.archivo, null); assert.match(x.motivo, /parou antes desta captura/); }
    const parcial = ler(dir, 'parcial.json'); assert.ok(parcial.id); assert.strictEqual(ler(brutos).id, parcial.id);
    // Como se as duas páginas fossem com login: já não se podem abrir
    fs.writeFileSync(path.join(dir, 'parcial.json'), JSON.stringify({ ...parcial, semCapturas: [0, 1] })); const bytes = feitas.map((x) => fs.readFileSync(path.join(dir, x), 'base64')); pedidos = 0;
    lancar('--recuperar', dir, '--formatos', 'html'); assert.strictEqual(await fim(f), 0, out); assert.strictEqual(pedidos, 0, 'nenhuma página se voltou a abrir');
    assert.deepStrictEqual(indice().filter((x) => x.archivo).map((x) => x.archivo).sort(), feitas); assert.deepStrictEqual(feitas.map((x) => fs.readFileSync(path.join(dir, x), 'base64')), bytes);
    const h = fs.readFileSync(path.join(dir, 'informe-pt.html'), 'utf8'); assert.ok(feitas.some((x) => h.includes(`<img src="${x}"`)), 'a captura está no relatório'); assert.match(h, /Sem captura: a auditoria parou antes desta captura\./); assert.doesNotMatch(h, /o elemento não estava visível/);
  } finally { if (f) f.kill('SIGKILL'); srv.closeAllConnections(); srv.close(); }
});
test('parou antes de consolidar: a leitura pedida com --nvda entra na recuperação; se o ficheiro já não existir, o relatório di-lo', { timeout: 120000 }, async () => {
  const leitura = path.join(tmp, 'nvda.json'), porPagina = [{ indice: 0, qw: { resultados: [], correctos: [], ejecucion: [{ pagina: 0, herramienta: 'qualweb', regla: 'qualweb:x', act: null, criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }] }, nav: { resultados: [], correctos: [], ejecucion: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [] } }];
  fs.writeFileSync(leitura, JSON.stringify({ version: '1', paginas: [{ url: 'https://x.pt/', leitura: ['heading, Olá'], titulos: [], tab: [] }] }));
  for (const existe of [true, false]) {
    const dir = path.join(tmp, `leitor-${existe}`); fs.mkdirSync(dir); if (!existe) fs.rmSync(leitura);
    gravarLote(dir, { lote: { k: 1, n: 1 }, idioma: 'es', proyecto: 'P', fecha: '2027-01-02 09:30 (UTC+01:00)', versiones: {}, semEvidencias: true, leitores: { nvda: leitura }, semCapturas: [], paginas: [{ indice: 0, nombre: 'a', url: 'https://x.pt/' }], porPagina }, 'parcial.json');
    const r = spawnSync(process.execPath, [CLI, '--recuperar', dir, '--formatos', 'html', ...(chrome ? ['--chrome', chrome] : [])], { encoding: 'utf8', timeout: 60000 }); assert.strictEqual(r.status, 0, r.stderr); const b = ler(dir, 'brutos.json').nvda, h = fs.readFileSync(path.join(dir, 'informe-es.html'), 'utf8');
    if (existe) assert.strictEqual(b.paginas[0].lectura[0].frase, 'heading, Olá'); else { assert.match(r.stderr, /não foi possível ler/); assert.match(h, /El archivo de la lectura ya no se puede leer \(nvda\.json\)/); assert.ok(!h.includes(tmp)); }
  }
});
test('--recuperar: recusa o que não pode recuperar e não mexe em nada', () => {
  const dir = path.join(tmp, 'nada'); fs.mkdirSync(dir); const corre = () => spawnSync(process.execPath, [CLI, '--recuperar', dir], { encoding: 'utf8' });
  let r = corre(); assert.strictEqual(r.status, 1); assert.match(r.stderr, /Não há nada para recuperar/);
  gravarLote(dir, { lote: { k: 1, n: 1 }, idioma: 'pt', proyecto: 'P', paginas: [{ indice: 0, url: 'https://x.pt/' }], porPagina: [] }, 'parcial.json'); r = corre(); assert.strictEqual(r.status, 1); assert.match(r.stderr, /Nenhuma página chegou a ser analisada/); assert.deepStrictEqual(fs.readdirSync(dir), ['parcial.json']);
  for (const mau of [['--recuperar'], ['--recuperar', dir, '--url', 'https://x.pt'], ['--recuperar', dir, '--regenerar', 'x'], ['--recuperar', dir, '--saida', 'y']]) assert.throws(() => args(mau), /--recuperar/);
});
test('o que se guarda a meio não leva a sessão nem segredos das páginas com login, nem nas falhas', async () => {
  const SEGREDO = 'valor-secreto-da-sessao-1234567890', login = { estado: { cookies: [{ name: 'sid', value: SEGREDO, domain: 'x.pt', path: '/' }], origins: [] }, separador: {} };
  const paginas = [0, 1, 2].map((indice) => ({ indice, nombre: `P${indice}`, url: `https://x.pt/${indice}`, login })), dir = path.join(tmp, 'segredo'), linhas = []; fs.mkdirSync(dir); const vistos = [];
  const res = (i) => ({ resultados: [{ pagina: i, elemento: { html: `<input value="${SEGREDO}">` } }], ejecucion: [{}], correctos: [], limites: [], avisos: [] });
  const qw = { evaluar: async (p) => { if (p.indice === 1) throw new Error(`ligação a /?x=${SEGREDO} falhou`); return res(p.indice); } };
  const nav = { verificar: async (p) => { if (p.indice === 2) throw new Error(`goto https://x.pt/?x=${SEGREDO} falhou`); return { urlFinal: p.url }; }, analizar: async (p, pq) => { await pq; return res(p.indice); } };
  await analisarPaginas({ paginas, qw, nav, n: 1, saida: dir, avisar: (e) => linhas.push(JSON.stringify(e)), escrever: (l) => linhas.push(l), aoConcluir: (porPagina) => { gravarLote(dir, { lote: { k: 1, n: 1 }, paginas, porPagina }, 'parcial.json'); vistos.push(fs.readFileSync(path.join(dir, 'parcial.json'), 'utf8')); } });
  assert.strictEqual(vistos.length, 3); for (const x of [...vistos, ...linhas]) assert.ok(!x.includes(SEGREDO), x); assert.doesNotMatch(vistos[2], /"login"|"cookies":\[/); assert.deepStrictEqual(lerLotes(dir, true).porPagina.length, 2);
});
test('data do relatório: hora desta máquina, com o fuso', () => {
  const r = spawnSync(process.execPath, ['-e', `const { dataLocal } = require(${JSON.stringify(CLI)}); console.log(dataLocal(new Date('2027-01-02T23:30:00Z')))`], { encoding: 'utf8', env: { ...process.env, TZ: 'Asia/Kolkata' } });
  if (!WIN) assert.strictEqual(r.stdout.trim(), '2027-01-03 05:00 (UTC+05:30)'); assert.match(dataLocal(), /^\d{4}-\d\d-\d\d \d\d:\d\d \(UTC[+-]\d\d:\d\d\)$/);
});

// A interface verdadeira, com uma auditoria falsa que obedece ao pedido. Devolve também os pedidos que a auditoria falsa recebeu
async function comInterface(nome, falsa, fn) {
  const app = path.join(tmp, nome), dados = path.join(tmp, `${nome}-dados`, 'Auditorias'), porta = await new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  for (const d of ['src', 'site', 'config', 'package.json', 'bin/interface.js']) fs.cpSync(path.join(RAIZ, d), path.join(app, d), { recursive: true });
  fs.symlinkSync(path.join(RAIZ, 'node_modules'), path.join(app, 'node_modules'), 'junction'); fs.writeFileSync(path.join(app, 'bin/auditar.js'), falsa);
  const url = `http://127.0.0.1:${porta}`, api = async (c, corpo, cab = { 'X-Auditoria': '1' }, method = corpo ? 'POST' : 'GET') => { const r = await fetch(url + c, { method, headers: method === 'GET' ? {} : cab, body: corpo ? JSON.stringify(corpo) : undefined }); return { codigo: r.status, ...(await r.json()) }; };
  let f = null; const abrir = async () => { f = spawn(process.execPath, [path.join(app, 'bin/interface.js')], { env: { ...process.env, AUDITORIA_DADOS: dados, AUDITORIA_PORTA: String(porta) }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((ok, no) => { f.stdout.on('data', (d) => /Interface/.test(d) && ok()); f.on('exit', () => no(new Error('a interface não arrancou'))); }); };
  try { await fn({ api, dados, url, abrir, matar: async () => { f.kill('SIGKILL'); await fim(f); } }); } finally { if (f) f.kill('SIGKILL'); }
}
const PARCIAL = { v: 1, lote: { k: 1, n: 1 }, paginas: [1, 2, 3].map((n) => ({ nombre: `https://a.exemplo/${n}`, url: `https://a.exemplo/${n}`, indice: n - 1 })), porPagina: [{ indice: 0 }] };
const INCOMPLETA = { paginas: PARCIAL.paginas.map((p, i) => (i ? { ...p, falha: { codigo: 'interrompida' } } : p)), resumen: { paginas: 1, resultadosBrutos: 0, incompleta: { paginas: [1, 2], qualweb: [], navegador: [], avisos: 0 }, entradas: { confirmado: 1, validar: 2, alarmes: 0 }, patrones: { confirmado: 1, validar: 2, descartado: 0 }, problemas: { confirmado: 1, validar: 2, descartado: 0 }, criterios: {} } };
const FALSA = `const fs=require('fs'),path=require('path'),a=process.argv.slice(2),v=(n)=>a[a.indexOf(n)+1];
if(a.includes('--recuperar')){const d=v('--recuperar');fs.writeFileSync(path.join(d,'resultados.json'),${JSON.stringify(JSON.stringify(INCOMPLETA))});for(const x of ['html','pdf','xlsx'])fs.writeFileSync(path.join(d,'informe-'+v('--idioma')+'.'+x),'x');fs.writeFileSync(path.join(d,'informe-'+v('--idioma')+'-auditor.html'),'x');fs.rmSync(path.join(d,'parcial.json'));setTimeout(()=>{},300);}
else{const d=v('--saida');if(!/vazia/.test(v('--projeto')))fs.writeFileSync(path.join(d,'parcial.json'),${JSON.stringify(JSON.stringify(PARCIAL))});
if(/partida/.test(v('--projeto'))){const b=Buffer.from('página é\\n');process.stdout.write(b.subarray(0,2));setTimeout(()=>process.stderr.write('do outro canal\\n'),150);setTimeout(()=>process.stdout.write(b.subarray(2)),300);setTimeout(()=>{console.error('Erro: falhou https://a.exemplo/?token=abc123segredo&x=1');process.exit(1)},450);}else setTimeout(()=>{},60000);}`;

test('interface: uma auditoria interrompida diz o que se pode recuperar, recupera e fica como as outras', { skip: WIN, timeout: 90000 }, async () => {
  await comInterface('app', FALSA, async ({ api, dados, url, abrir, matar }) => {
    const livre = () => ate(async () => !(await api('/api/estado')).trabalho, 9000, 'não acabou');
    await abrir();
    for (const d of [dados, path.join(dados, '.subidas')]) assert.strictEqual(fs.statSync(d).mode & 0o777, 0o700, d);
    const comecar = async (projeto) => { const { id } = await api('/api/auditorias', { urls: ['https://a.exemplo/1?token=abc123segredo&x=1'], projeto, idioma: 'pt' }); return id; };
    // Cancelada com uma página feita
    const a = await comecar('Uma'), pasta = path.join(dados, a); await ate(() => fs.existsSync(path.join(pasta, 'parcial.json')), 9000, 'não começou'); assert.strictEqual(fs.statSync(pasta).mode & 0o777, 0o700);
    assert.strictEqual((await api(`/api/auditorias/${a}/recuperar`, {})).codigo, 409); await api('/api/trabalho/cancelar', {}); await livre();
    let x = await api(`/api/auditorias/${a}`); assert.strictEqual(x.estado, 'cancelada'); assert.deepStrictEqual(x.recuperavel, { feitas: 1, total: 3 }); assert.match(x.fichas[0].erro, /Foi cancelada\. Ficaram guardadas 1 de 3 páginas/);
    // Sem nenhuma página feita não há nada para oferecer
    const v = await comecar('vazia'); await new Promise((ok) => setTimeout(ok, 500)); await api('/api/trabalho/cancelar', {}); await livre(); assert.strictEqual((await api(`/api/auditorias/${v}`)).recuperavel, null); assert.strictEqual((await api(`/api/auditorias/${v}/recuperar`, {})).codigo, 400);
    // A ferramenta morre a meio (computador desligado)
    const b = await comecar('Duas'); await ate(() => fs.existsSync(path.join(dados, b, 'parcial.json')), 9000, 'não começou'); const pid = spawnSync('pgrep', ['-f', path.join(dados, b)], { encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean).map(Number); await matar(); for (const p of pid) try { process.kill(p, 'SIGKILL'); } catch (e) { /* já saiu */ }
    // Um auditoria.json estragado continua na lista, sem ações que falhariam, e a pasta fica como está
    const mau = path.join(dados, '2026-01-01_1000_partida-a-meio'); fs.mkdirSync(mau); fs.chmodSync(mau, 0o755); fs.writeFileSync(path.join(mau, 'auditoria.json'), '{"id":"x","pro');
    await abrir(); x = await api(`/api/auditorias/${b}`); assert.strictEqual(x.estado, 'interrompida'); assert.deepStrictEqual(x.recuperavel, { feitas: 1, total: 3 });
    const lista = (await api('/api/auditorias')).auditorias, i = lista.find((y) => y.ilegivel); assert.ok(i && i.fichas[0].erro.includes(mau)); assert.strictEqual(lista.length, 4); assert.strictEqual(fs.statSync(mau).mode & 0o777, 0o755);
    for (const acao of ['recuperar', 'regenerar']) assert.strictEqual((await api(`/api/auditorias/${i.id}/${acao}`, {})).codigo, 400); assert.strictEqual(fs.readFileSync(path.join(mau, 'auditoria.json'), 'utf8'), '{"id":"x","pro');
    // As mesmas proteções do /regenerar
    assert.strictEqual((await api(`/api/auditorias/${a}/recuperar`, {}, {})).codigo, 403); assert.strictEqual((await api(`/api/auditorias/${a}/recuperar`, {}, { 'X-Auditoria': '1', Origin: 'https://mau.exemplo' })).codigo, 403); assert.strictEqual((await api('/api/auditorias/nao-existe/recuperar', {})).codigo, 404);
    // Na página: botão com as contagens, resultado incompleto e lista atualizada
    const { chromium } = require('playwright'), br = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
    try {
      const page = await br.newPage(); await page.goto(`${url}/?auditoria=${a}`); const botao = page.getByRole('button', { name: 'Gerar relatório com o que foi analisado (1 de 3 páginas)' }); await botao.waitFor(); await botao.focus(); await page.keyboard.press('Enter');
      await page.waitForSelector('#aviso-incompleta'); await page.waitForFunction(() => /Geração do relatório concluída, mas incompleta/.test(document.querySelector('#anuncio').textContent)); assert.strictEqual(await page.evaluate(() => document.activeElement.id), 't-resultado'); assert.strictEqual(await page.locator('[data-recuperar]').count(), 0);
      assert.match(await page.locator('#resultado').innerText(), /A auditoria parou antes de analisar esta página/); await page.waitForFunction(() => /2 (de 3 )?páginas? não analisadas|páginas não analisadas/i.test(document.querySelector('#historico').textContent));
    } finally { await br.close(); }
    x = await api(`/api/auditorias/${a}`); assert.strictEqual(x.estado, 'concluida'); assert.strictEqual(x.recuperavel, null); assert.ok(x.fichas[0].ficheiros.html); assert.strictEqual((await api(`/api/auditorias/${a}/recuperar`, {})).codigo, 400);
    // Registo: caracteres inteiros, um resto por canal e sem valores de parâmetros secretos
    // «Remover todas» deixa a que não se consegue ler, e diz porquê
    const br2 = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
    try {
      const page = await br2.newPage(); await page.goto(url); await page.click('#remover-todas'); assert.match(await page.locator('#d-confirmar').innerText(), /Fica uma auditoria que não foi possível ler/); await page.click('#confirmar-sim');
      await page.waitForFunction(() => /3 auditorias removidas/.test(document.querySelector('#mensagem-fecho').textContent)); assert.deepStrictEqual(fs.readdirSync(dados).filter((n) => !n.startsWith('.') && fs.statSync(path.join(dados, n)).isDirectory()), [path.basename(mau)]); assert.ok(await page.locator('#remover-todas').isHidden());
      await page.click('[data-remover]:not(#remover-todas)'); await page.click('#confirmar-sim'); await page.waitForFunction(() => /Ainda não há auditorias/.test(document.querySelector('#historico').textContent)); assert.ok(!fs.existsSync(mau), 'uma a uma, sim');
    } finally { await br2.close(); }
    const c = await comecar('partida'); await livre(); const log = fs.readFileSync(path.join(dados, c, 'auditoria.log'), 'utf8'); assert.match(log, /^página é$/m); assert.match(log, /^do outro canal$/m); assert.ok(!log.includes('abc123segredo')); assert.match(log, /token=…&x=1/);
    x = await api(`/api/auditorias/${c}`); assert.strictEqual(x.estado, 'erro'); assert.ok(!x.erro.includes('abc123segredo')); assert.ok(x.recuperavel); assert.ok(x.entrada.urls[0].includes('token=abc123segredo'), 'o endereço analisado não muda');
  });
});
test('resultados e estado gravam-se de uma só vez: uma falha a meio deixa o ficheiro anterior inteiro', () => {
  const { gravar } = require('../src/gravar'), dir = path.join(tmp, 'inteiro'), f = path.join(dir, 'resultados.json'); fs.mkdirSync(dir); fs.writeFileSync(f, 'antigo');
  const original = fs.writeFileSync; fs.writeFileSync = (n, t) => { original(n, String(t).slice(0, 3)); throw new Error('ENOSPC'); }; try { assert.throws(() => gravar(f, 'conteúdo novo'), /ENOSPC/); } finally { fs.writeFileSync = original; }
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'antigo'); assert.deepStrictEqual(fs.readdirSync(dir), ['resultados.json']); gravar(f, 'novo'); assert.strictEqual(fs.readFileSync(f, 'utf8'), 'novo');
  for (const [n, re] of [['bin/auditar.js', /writeFileSync\((ruta\('html'\)|doAuditor)/], ['src/evidencias.js', /writeFileSync/]]) assert.doesNotMatch(fs.readFileSync(path.join(RAIZ, n), 'utf8'), re, n);
  for (const n of ['bin/auditar.js', 'src/interface/servidor.js']) assert.doesNotMatch(fs.readFileSync(path.join(RAIZ, n), 'utf8'), /writeFileSync\([^;]*(resultados|brutos|validacao|auditoria)\.json/, n);
});
