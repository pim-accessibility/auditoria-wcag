'use strict';
// Cancelar com processos reais: a auditoria sai depressa, sem browsers vivos nem relatórios, e a interface não deixa órfãos.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const net = require('net');
const { spawn, execFileSync } = require('child_process');
const { chromeDisponivel } = require('../src/chrome');
const RAIZ = path.join(__dirname, '..'), WIN = process.platform === 'win32';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cancelar-')); after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (fn, ms, erro) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return; await esperar(50); } throw new Error(erro); };
const saida = (f) => new Promise((ok) => (f.exitCode !== null || f.signalCode ? ok(f.exitCode) : f.on('exit', ok)));
const processos = () => execFileSync('ps', ['-axo', 'pid=,ppid=,stat='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/)).filter((x) => !x[2].startsWith('Z')).map((x) => [Number(x[0]), Number(x[1])]);
const vivos = (pids) => { const l = new Set(processos().map((x) => x[0])); return [...pids].filter((p) => l.has(p)); };
// Só os descendentes do processo do teste, nunca outros browsers da máquina
const descendentes = (pid) => { const l = processos(), out = []; const ver = (p) => { for (const [f, pai] of l) if (pai === p) { out.push(f); ver(f); } }; ver(pid); return out; };

test('auditoria: um sinal a meio termina tudo em segundos, sem browsers vivos nem relatórios', { skip: WIN, timeout: 90000 }, async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><html lang="pt"><title>P</title><main><h1>P</h1>${'<a href="/x">L</a><button>b</button>'.repeat(15)}</main></html>`); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}/`, chrome = chromeDisponivel();
  try {
    for (const [sinal, codigo, espera] of [['SIGTERM', 143, 3000], ['SIGINT', 130, 0], ['SIGHUP', 129, 1500]]) {
      const dir = path.join(tmp, sinal), f = spawn(process.execPath, [path.join(RAIZ, 'bin/auditar.js'), '--url', `${base}1`, '--url', `${base}2`, '--url', `${base}3`, '--paralelo', '2', '--saida', dir, ...(chrome ? ['--chrome', chrome] : [])], { env: { ...process.env, AUDITAR_PROGRESO: '1' } });
      let out = ''; f.stdout.on('data', (d) => { out += d; }); f.stderr.on('data', (d) => { out += d; });
      try {
        await ate(() => out.includes('"fase":"pagina"'), 30000, `não começou: ${out}`); await esperar(espera);
        const l = descendentes(f.pid); assert.ok(l.length >= 2, 'sem browsers para matar'); const t = Date.now(); f.kill(sinal);
        assert.strictEqual(await Promise.race([saida(f), esperar(5000).then(() => 'não saiu')]), codigo, sinal); assert.ok(Date.now() - t < 5000);
        await ate(() => !vivos(l).length, 2000, `browsers vivos depois de ${sinal}`);
        assert.match(out, /Cancelado/); assert.doesNotMatch(out, /Concluído|"fase":"(consolidar|informes|fin)"/); assert.deepStrictEqual(fs.readdirSync(dir).filter((x) => /^(informe|resultados)/.test(x)), []);
      } finally { f.kill('SIGKILL'); }
    }
  } finally { srv.closeAllConnections(); srv.close(); }
});
test('relatórios: cancelar a meio da geração repõe os anteriores e não deixa nenhum novo', { skip: WIN, timeout: 30000 }, async () => {
  const dir = path.join(tmp, 'meio'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'informe-pt.html'), 'antigo');
  // O auditar.js real, com o PDF preso: o HTML novo já está escrito quando chega o sinal
  const guiao = `const M=require('module'),o=M._load;M._load=function(p,...a){return /informe\\/pdf$/.test(p)?{generar:()=>{console.log('preso');return new Promise((ok)=>setTimeout(ok,60000))}}:/informe\\/html$/.test(p)?{...o.call(this,p,...a),generar:()=>'novo'}:o.call(this,p,...a)};process.argv=[process.argv[0],${JSON.stringify(path.join(RAIZ, 'bin/auditar.js'))},'--regenerar',${JSON.stringify(path.join(dir, 'resultados.json'))},'--formatos','html,pdf'];M.runMain();`;
  fs.writeFileSync(path.join(dir, 'brutos.json'), JSON.stringify({ base: null, porPagina: [], nvda: null })); fs.writeFileSync(path.join(dir, 'resultados.json'), JSON.stringify({ proyecto: 'P', fecha: 'f', idioma: 'pt', versiones: {}, paginas: [], patrones: [], problemas: [] }));
  const g = path.join(tmp, 'guiao.js'); fs.writeFileSync(g, guiao); const f = spawn(process.execPath, [g], { env: { ...process.env, CHROME_PATH: '/nao/existe' } }); let out = ''; f.stdout.on('data', (d) => { out += d; }); f.stderr.on('data', (d) => { out += d; });
  try {
    await ate(() => out.includes('preso'), 15000, out); assert.strictEqual(fs.readFileSync(path.join(dir, 'informe-pt.html'), 'utf8'), 'novo'); f.kill('SIGTERM'); assert.strictEqual(await saida(f), 143, out);
    assert.deepStrictEqual(fs.readdirSync(dir).filter((x) => /^informe/.test(x)), ['informe-pt.html']); assert.strictEqual(fs.readFileSync(path.join(dir, 'informe-pt.html'), 'utf8'), 'antigo');
  } finally { f.kill('SIGKILL'); }
});
test('interface: uma auditoria que ignora o sinal é morta com os descendentes, ao cancelar e ao fechar a ferramenta', { skip: WIN, timeout: 90000 }, async () => {
  const app = path.join(tmp, 'app'), pids = path.join(tmp, 'pids'), porta = await new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  for (const d of ['src', 'site', 'package.json', 'bin/interface.js']) fs.cpSync(path.join(RAIZ, d), path.join(app, d), { recursive: true });
  fs.symlinkSync(path.join(RAIZ, 'node_modules'), path.join(app, 'node_modules'), 'junction');
  // Auditoria falsa e teimosa, com um filho noutro grupo de processos, como os browsers. Sai sozinha ao fim de 40 s
  fs.writeFileSync(path.join(app, 'bin/auditar.js'), `process.on('SIGTERM',()=>{});const f=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},40000)'],{detached:true,stdio:'ignore'});require('fs').writeFileSync(${JSON.stringify(pids)},process.pid+' '+f.pid);setTimeout(()=>process.exit(0),40000);`);
  const f = spawn(process.execPath, [path.join(app, 'bin/interface.js')], { env: { ...process.env, AUDITORIA_DADOS: path.join(tmp, 'dados'), AUDITORIA_PORTA: String(porta) }, stdio: ['ignore', 'pipe', 'inherit'] });
  const api = async (c, corpo) => { const r = await fetch(`http://127.0.0.1:${porta}${c}`, corpo ? { method: 'POST', headers: { 'X-Auditoria': '1' }, body: JSON.stringify(corpo) } : {}); return r.json(); };
  const comecar = async () => { fs.rmSync(pids, { force: true }); const { id } = await api('/api/auditorias', { urls: ['https://a.exemplo/'] }); await ate(() => fs.existsSync(pids) && / \d+$/.test(fs.readFileSync(pids, 'utf8')), 10000, 'não arrancou'); return { id, l: fs.readFileSync(pids, 'utf8').split(' ').map(Number) }; };
  try {
    await new Promise((ok, no) => { f.stdout.on('data', (d) => /Interface/.test(d) && ok()); f.on('exit', () => no(new Error('a interface não arrancou'))); });
    const a = await comecar(); assert.strictEqual(vivos(a.l).length, 2); await api('/api/trabalho/cancelar', {}); await api('/api/trabalho/cancelar', {}); // carregar duas vezes não faz mal
    await ate(async () => !(await api('/api/estado')).trabalho, 9000, 'ficou em «A cancelar…»'); assert.deepStrictEqual(vivos(a.l), []); assert.strictEqual((await api(`/api/auditorias/${a.id}`)).estado, 'cancelada');
    const b = await comecar(); await api('/api/encerrar', { cancelar: true });
    assert.strictEqual(await Promise.race([saida(f), esperar(9000).then(() => 'não saiu')]), 0); assert.deepStrictEqual(vivos(b.l), []);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'dados', b.id, 'auditoria.json'))).estado, 'cancelada');
  } finally { f.kill('SIGKILL'); try { for (const p of fs.readFileSync(pids, 'utf8').split(' ')) try { process.kill(Number(p), 'SIGKILL'); } catch (e) { /* já saiu */ } } catch (e) { /* não arrancou */ } }
});
