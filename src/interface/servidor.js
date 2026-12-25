'use strict';
// Interface local: recebe as entradas, chama a CLI bin/auditar.js (o motor aprovado, sem alterações)
// e mostra o progresso, os resultados e o histórico. Só escuta em 127.0.0.1.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const JSZip = require('jszip');

const RAIZ = path.join(__dirname, '..', '..');
const AUDITAR = path.join(RAIZ, 'bin', 'auditar.js');
const PUBLICO = path.join(__dirname, 'publico');
const SITE = path.join(__dirname, '..', '..', 'site'); // a página dos testes manuais é a mesma que está no GitHub
const VERSAO = require(path.join(RAIZ, 'package.json')).version;
const PORTA = Number(process.env.AUDITORIA_PORTA) || 4787;
const DADOS = path.resolve(process.env.AUDITORIA_DADOS || path.join(os.homedir(), 'Auditorias-WCAG'));
const SUBIDAS = path.join(DADOS, '.subidas');
const LIMITE_FICHEIRO = 400 * 1024 * 1024;
const HOSTS = new Set([`127.0.0.1:${PORTA}`, `localhost:${PORTA}`]);

fs.mkdirSync(SUBIDAS, { recursive: true });

// ---------- utilitários
const json = (res, codigo, obj) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const erro = (res, codigo, mensagem) => json(res, codigo, { erro: mensagem });
const lerJson = (f, def = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return def; } };
const lerCorpo = (req, max = 2 * 1024 * 1024) => new Promise((ok, falha) => {
  const partes = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > max) { falha(new Error('Pedido demasiado grande.')); req.destroy(); } else partes.push(c); });
  req.on('end', () => ok(Buffer.concat(partes))); req.on('error', falha);
});
const slug = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'auditoria';
// Caminho relativo seguro dentro de uma pasta (sem «..», sem caminhos absolutos)
function dentro(base, rel) {
  const limpo = String(rel || '').replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..').join('/');
  if (!limpo) return null;
  const alvo = path.resolve(base, limpo);
  return alvo.startsWith(path.resolve(base) + path.sep) ? alvo : null;
}
const idValido = (id) => /^[\w.-]{1,120}$/.test(id || '') && !id.startsWith('.');

// ---------- histórico
function relatorios(dir) {
  const out = {};
  let lista = [];
  try { lista = fs.readdirSync(dir); } catch (e) { return out; }
  for (const f of lista) {
    const m = /^informe-(es|pt)\.(html|pdf|xlsx)$/.exec(f);
    if (m) (out[m[1]] = out[m[1]] || {})[m[2]] = f;
  }
  return out;
}
function auditoria(id) {
  const dir = path.join(DADOS, id);
  const meta = lerJson(path.join(dir, 'auditoria.json'));
  if (!meta) return null;
  const r = lerJson(path.join(dir, 'resultados.json'));
  const ev = lerJson(path.join(dir, 'evidencias', 'indice.json'), {});
  return {
    ...meta, pasta: dir, relatorios: relatorios(dir), validacao: fs.existsSync(path.join(dir, 'validacao.json')),
    resumen: r ? r.resumen : meta.resumen || null,
    evidencias: { guardadas: Object.values(ev).filter((v) => v.archivo).length, total: Object.keys(ev).length }
  };
}
function historico() {
  let ids = [];
  try { ids = fs.readdirSync(DADOS).filter((d) => idValido(d) && fs.existsSync(path.join(DADOS, d, 'auditoria.json'))); } catch (e) { /* vazio */ }
  return ids.map(auditoria).filter(Boolean).sort((a, b) => (b.criada || '').localeCompare(a.criada || ''));
}
function gravarMeta(id, mudancas) {
  const f = path.join(DADOS, id, 'auditoria.json');
  const m = { ...(lerJson(f) || {}), ...mudancas };
  fs.writeFileSync(f, JSON.stringify(m, null, 1));
  return m;
}
// Auditorias que ficaram a meio (por exemplo, computador desligado)
for (const a of historico()) if (a.estado === 'em-curso') gravarMeta(a.id, { estado: 'interrompida' });

// ---------- trabalho em curso (um de cada vez) e eventos em direto
let trabalho = null;
const clientes = new Set();
function emitir(tipo, dados) { const msg = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`; for (const c of clientes) c.write(msg); }
const resumoTrabalho = () => trabalho && { id: trabalho.id, tipo: trabalho.tipo, idioma: trabalho.idioma, estado: trabalho.estado, progresso: trabalho.progresso, inicio: trabalho.inicio, projeto: trabalho.projeto };

function executar({ id, tipo, idioma, projeto, args }) {
  const dir = path.join(DADOS, id);
  const log = fs.createWriteStream(path.join(dir, 'auditoria.log'), { flags: 'a' });
  log.write(`\n=== ${new Date().toISOString()} · ${tipo} · node bin/auditar.js ${args.join(' ')}\n`);
  const filho = spawn(process.execPath, [AUDITAR, ...args], { cwd: RAIZ, env: { ...process.env, AUDITAR_PROGRESO: '1' }, windowsHide: true });
  trabalho = { id, tipo, idioma, projeto, filho, estado: 'em-curso', progresso: { fase: 'inicio' }, inicio: new Date().toISOString(), linhas: [] };
  emitir('estado', resumoTrabalho());
  let resto = '';
  const tratar = (texto) => {
    resto += texto;
    const partes = resto.split(/\r?\n/); resto = partes.pop();
    for (const l of partes) {
      if (l.startsWith('@@PROGRESO ')) {
        try { trabalho.progresso = JSON.parse(l.slice(11)); emitir('progresso', trabalho.progresso); } catch (e) { /* linha incompleta */ }
      } else if (l.trim()) {
        log.write(l + '\n'); trabalho.linhas.push(l); if (trabalho.linhas.length > 400) trabalho.linhas.shift();
        emitir('linha', l);
      }
    }
  };
  filho.stdout.on('data', (d) => tratar(d.toString()));
  filho.stderr.on('data', (d) => tratar(d.toString()));
  filho.on('close', (codigo) => {
    if (resto.trim()) tratar('\n');
    const cancelado = trabalho.cancelado;
    const estado = cancelado ? 'cancelada' : codigo === 0 ? 'concluida' : 'erro';
    const ultimo = trabalho.linhas.filter((l) => /Erro/.test(l)).pop() || trabalho.linhas[trabalho.linhas.length - 1] || '';
    if (tipo === 'auditoria') gravarMeta(id, { estado, terminada: new Date().toISOString(), erro: estado === 'erro' ? ultimo : undefined });
    else gravarMeta(id, { ultimaRegeneracao: { idioma, estado, data: new Date().toISOString(), erro: estado === 'erro' ? ultimo : undefined } });
    log.end(`=== fim: ${estado} (código ${codigo})\n`);
    trabalho.estado = estado;
    emitir('fim', { ...resumoTrabalho(), erro: estado === 'erro' ? ultimo : null, auditoria: auditoria(id) });
    trabalho = null;
  });
}
function parar(filho) {
  if (!filho || filho.exitCode !== null) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(filho.pid), '/T', '/F'], { windowsHide: true });
  else filho.kill('SIGTERM');
}

// ---------- entradas carregadas
// Procura a pasta do site dentro do que foi carregado (um ZIP traz muitas vezes pastas à volta)
function procurarRaiz(base, paginasDef) {
  const pastas = [];
  const percorrer = (d, prof) => {
    if (prof > 5) return;
    pastas.push({ d, prof });
    for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.') && e.name !== '__MACOSX' && e.name !== 'node_modules') percorrer(path.join(d, e.name), prof + 1);
  };
  percorrer(base, 0);
  pastas.sort((a, b) => a.prof - b.prof);
  if (paginasDef && paginasDef.paginas && paginasDef.paginas.length) {
    const primeira = String(paginasDef.paginas[0].caminho || paginasDef.paginas[0].ruta || '').split(/[#?]/)[0];
    const r = pastas.find(({ d }) => primeira && fs.existsSync(path.join(d, primeira)));
    if (r) return r.d;
    throw new Error(`A lista de vistas indica «${primeira}», mas esse ficheiro não existe no que foi carregado.`);
  }
  const comIndex = pastas.find(({ d }) => fs.existsSync(path.join(d, 'index.html')));
  if (comIndex) return comIndex.d;
  const comHtml = pastas.find(({ d }) => fs.readdirSync(d).some((f) => /\.html?$/i.test(f)));
  if (comHtml) return comHtml.d;
  throw new Error('Não encontrei nenhum ficheiro HTML no que foi carregado.');
}
async function extrairZip(ficheiro, destino) {
  const zip = await JSZip.loadAsync(fs.readFileSync(ficheiro));
  let n = 0;
  for (const nome of Object.keys(zip.files)) {
    const e = zip.files[nome];
    if (e.dir || nome.startsWith('__MACOSX/')) continue;
    const alvo = dentro(destino, nome);
    if (!alvo) continue; // ignora caminhos fora da pasta
    fs.mkdirSync(path.dirname(alvo), { recursive: true });
    fs.writeFileSync(alvo, await e.async('nodebuffer'));
    n++;
  }
  return n;
}

async function novaAuditoria(corpo) {
  const urls = (Array.isArray(corpo.urls) ? corpo.urls : []).map((u) => String(u).trim()).filter(Boolean);
  for (const u of urls) { let ok = false; try { ok = /^https?:$/.test(new URL(u).protocol); } catch (e) { /* inválido */ } if (!ok) throw new Error(`URL inválido: ${u}. Use endereços que comecem por http:// ou https://.`); }
  const subida = corpo.subida && idValido(corpo.subida) ? path.join(SUBIDAS, corpo.subida) : null;
  if (subida && !fs.existsSync(subida)) throw new Error('Os ficheiros carregados já não estão disponíveis. Volte a carregá-los.');
  if (!urls.length && !subida) throw new Error('Indique pelo menos um URL ou carregue uma pasta, um ficheiro ZIP ou um ficheiro HTML.');
  const idioma = corpo.idioma === 'pt' ? 'pt' : 'es';
  let paginasDef = null;
  if (corpo.paginas) {
    try { paginasDef = typeof corpo.paginas === 'string' ? JSON.parse(corpo.paginas) : corpo.paginas; } catch (e) { throw new Error('A lista de vistas não é um JSON válido.'); }
    if (!paginasDef || !Array.isArray(paginasDef.paginas)) throw new Error('A lista de vistas tem de ter a propriedade «paginas» (ver exemplos/vistas.json).');
    if (!subida) throw new Error('A lista de vistas só se usa com uma pasta, um ZIP ou um ficheiro HTML carregado.');
  }
  const projeto = String(corpo.projeto || (paginasDef && paginasDef.projeto) || corpo.nomeEntrada || (urls[0] && new URL(urls[0]).hostname) || 'Auditoria').slice(0, 120);
  const agora = new Date();
  const carimbo = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}_${String(agora.getHours()).padStart(2, '0')}${String(agora.getMinutes()).padStart(2, '0')}`;
  let id = `${carimbo}_${slug(projeto)}`; for (let k = 2; fs.existsSync(path.join(DADOS, id)); k++) id = `${carimbo}_${slug(projeto)}-${k}`;
  const dir = path.join(DADOS, id);
  fs.mkdirSync(dir, { recursive: true });

  const args = [];
  const entrada = { urls, ficheiros: null };
  try {
    if (subida) {
      const destino = path.join(dir, 'entrada');
      const ficheiros = fs.readdirSync(subida);
      if (ficheiros.length === 1 && /\.zip$/i.test(ficheiros[0]) && fs.statSync(path.join(subida, ficheiros[0])).isFile()) {
        const n = await extrairZip(path.join(subida, ficheiros[0]), destino);
        entrada.ficheiros = { tipo: 'zip', nome: ficheiros[0], n };
      } else {
        fs.renameSync(subida, destino);
        entrada.ficheiros = { tipo: ficheiros.length === 1 && /\.html?$/i.test(ficheiros[0]) ? 'html' : 'pasta', nome: corpo.nomeEntrada || ficheiros[0], n: contar(destino) };
      }
      fs.rmSync(subida, { recursive: true, force: true });
      const raiz = procurarRaiz(destino, paginasDef);
      entrada.raiz = path.relative(dir, raiz).split(path.sep).join('/');
      args.push('--pasta', raiz);
      if (paginasDef) { fs.writeFileSync(path.join(dir, 'paginas.json'), JSON.stringify(paginasDef, null, 1)); args.push('--paginas', path.join(dir, 'paginas.json')); }
    }
    for (const u of urls) args.push('--url', u);
    args.push('--idioma', idioma, '--saida', dir, '--projeto', projeto);
    if (corpo.evidencias === false) args.push('--sem-evidencias');
    if (corpo.leitor === false) args.push('--sem-leitor');
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  gravarMeta(id, { id, projeto, criada: agora.toISOString(), estado: 'em-curso', idioma, entrada, evidencias: corpo.evidencias !== false, versao: VERSAO });
  executar({ id, tipo: 'auditoria', idioma, projeto, args });
  return id;
}
function contar(d) { let n = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) n += e.isDirectory() ? contar(path.join(d, e.name)) : 1; return n; }

// ---------- ficheiros estáticos
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.pdf': 'application/pdf', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
function enviarFicheiro(res, f, { descarregar, cabecalhos = {} } = {}) {
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) return erro(res, 404, 'Ficheiro não encontrado.');
    const h = { 'Content-Type': TIPOS[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...cabecalhos };
    if (descarregar) h['Content-Disposition'] = `attachment; filename="${path.basename(descarregar).replace(/[^\w.-]/g, '_')}"`;
    res.writeHead(200, h);
    fs.createReadStream(f).pipe(res);
  });
}
const CSP_VALIDAR = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'";
const CSP_APP = "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

// ---------- rotas
async function tratar(req, res) {
  // Só pedidos feitos a este computador; recusa outros nomes de anfitrião (proteção contra DNS rebinding)
  if (!HOSTS.has(req.headers.host)) return erro(res, 403, 'Acesso apenas a partir deste computador.');
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;
  // Pedidos que alteram algo: só da própria interface (cabeçalho próprio e mesma origem)
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origem = req.headers.origin;
    if (req.headers['x-auditoria'] !== '1' || (origem && !HOSTS.has(origem.replace(/^http:\/\//, '')))) return erro(res, 403, 'Pedido recusado.');
  }

  if (req.method === 'GET' && (p === '/' || p === '/index.html')) return enviarFicheiro(res, path.join(PUBLICO, 'index.html'), { cabecalhos: { 'Content-Security-Policy': CSP_APP } });
  if (req.method === 'GET' && p === '/validar.html') return enviarFicheiro(res, path.join(SITE, 'validar.html'), { cabecalhos: { 'Content-Security-Policy': CSP_VALIDAR } });
  if (req.method === 'GET' && /^\/(validar\.js|validar\.css|validacao-nucleo\.js|testes\.json|criterios\.json|vendor\/exceljs\.min\.js)$/.test(p)) return enviarFicheiro(res, path.join(SITE, ...p.slice(1).split('/')));
  if (req.method === 'GET' && /^\/(app\.js|estilos\.css)$/.test(p)) return enviarFicheiro(res, path.join(PUBLICO, p.slice(1)));

  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (p === '/api/identidade') return json(res, 200, { app: 'auditoria-wcag', versao: VERSAO, pid: process.pid });
  if (p === '/api/estado') return json(res, 200, { trabalho: resumoTrabalho(), linhas: trabalho ? trabalho.linhas.slice(-200) : [], dados: DADOS, versao: VERSAO });

  if (p === '/api/eventos') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`event: estado\ndata: ${JSON.stringify(resumoTrabalho())}\n\n`);
    clientes.add(res);
    const batimento = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clientes.delete(res); clearInterval(batimento); });
    return;
  }

  if (req.method === 'POST' && p === '/api/subidas') {
    const id = crypto.randomBytes(9).toString('hex');
    fs.mkdirSync(path.join(SUBIDAS, id), { recursive: true });
    return json(res, 200, { id });
  }
  let m = /^\/api\/subidas\/([a-f0-9]{18})\/ficheiro$/.exec(p);
  if (m && req.method === 'PUT') {
    const base = path.join(SUBIDAS, m[1]);
    if (!fs.existsSync(base)) return erro(res, 404, 'Carregamento desconhecido.');
    const alvo = dentro(base, url.searchParams.get('caminho'));
    if (!alvo) return erro(res, 400, 'Nome de ficheiro inválido.');
    try {
      const corpo = await lerCorpo(req, LIMITE_FICHEIRO);
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      fs.writeFileSync(alvo, corpo);
      return json(res, 200, { ok: true });
    } catch (e) { return erro(res, 413, e.message); }
  }

  if (p === '/api/auditorias' && req.method === 'GET') return json(res, 200, { auditorias: historico(), dados: DADOS });
  if (p === '/api/auditorias' && req.method === 'POST') {
    if (trabalho) return erro(res, 409, 'Já há uma auditoria em curso. Espere que termine ou cancele-a.');
    try {
      const corpo = JSON.parse((await lerCorpo(req)).toString('utf8') || '{}');
      const id = await novaAuditoria(corpo);
      return json(res, 200, { id });
    } catch (e) { return erro(res, 400, e.message); }
  }
  m = /^\/api\/auditorias\/([^/]+)$/.exec(p);
  if (m && req.method === 'GET') { const a = idValido(m[1]) && auditoria(m[1]); return a ? json(res, 200, a) : erro(res, 404, 'Auditoria não encontrada.'); }
  m = /^\/api\/auditorias\/([^/]+)\/regenerar$/.exec(p);
  if (m && req.method === 'POST') {
    if (trabalho) return erro(res, 409, 'Já há um trabalho em curso. Espere que termine.');
    const a = idValido(m[1]) && auditoria(m[1]);
    if (!a) return erro(res, 404, 'Auditoria não encontrada.');
    if (!fs.existsSync(path.join(a.pasta, 'brutos.json'))) return erro(res, 400, 'Esta auditoria não tem resultados brutos para regenerar.');
    const corpo = JSON.parse((await lerCorpo(req)).toString('utf8') || '{}');
    const idioma = corpo.idioma === 'pt' ? 'pt' : 'es';
    executar({ id: a.id, tipo: 'regenerar', idioma, projeto: a.projeto, args: ['--regenerar', path.join(a.pasta, 'resultados.json'), '--idioma', idioma] });
    return json(res, 200, { id: a.id });
  }
  if (req.method === 'POST' && p === '/api/trabalho/cancelar') {
    if (!trabalho) return erro(res, 409, 'Não há nenhum trabalho em curso.');
    trabalho.cancelado = true; parar(trabalho.filho);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/encerrar') {
    const corpo = JSON.parse((await lerCorpo(req)).toString('utf8') || '{}');
    if (trabalho && !corpo.cancelar) return erro(res, 409, 'Há uma auditoria em curso. Se fechar agora, ela é cancelada.');
    json(res, 200, { ok: true });
    encerrar();
    return;
  }

  // Remover uma auditoria guardada (só pastas com auditoria.json dentro da pasta de dados)
  m = /^\/api\/auditorias\/([^/]+)$/.exec(p);
  if (m && req.method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    if (!idValido(id) || !fs.existsSync(path.join(DADOS, id, 'auditoria.json'))) return erro(res, 404, 'Auditoria não encontrada.');
    if (trabalho && trabalho.id === id) return erro(res, 409, 'Esta auditoria está em curso.');
    fs.rmSync(path.join(DADOS, id), { recursive: true, force: true });
    return json(res, 200, { ok: true });
  }

  // Relatórios e evidências de uma auditoria do histórico
  m = /^\/historico\/([^/]+)\/(.+)$/.exec(p);
  if (m && req.method === 'GET') {
    const [, id, rel] = m;
    if (!idValido(id) || !/^(validacao\.json|informe-(es|pt)\.(html|pdf|xlsx)|evidencias\/p\d+-\d+\.jpg)$/.test(rel)) return erro(res, 404, 'Ficheiro não encontrado.');
    const descarregar = url.searchParams.has('descarregar') ? `${id}_${rel}` : null;
    return enviarFicheiro(res, path.join(DADOS, id, ...rel.split('/')), { descarregar });
  }
  return erro(res, 404, 'Não encontrado.');
}

const servidor = http.createServer((req, res) => { tratar(req, res).catch((e) => { try { erro(res, 500, e.message); } catch (x) { /* resposta já enviada */ } }); });
function encerrar() {
  if (trabalho) { trabalho.cancelado = true; parar(trabalho.filho); }
  for (const c of clientes) { c.write('event: encerrar\ndata: {}\n\n'); c.end(); }
  setTimeout(() => process.exit(0), 600);
}

function iniciar() {
  return new Promise((ok, falha) => {
    servidor.once('error', falha);
    servidor.listen(PORTA, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${PORTA}/`, dados: DADOS }));
  });
}

module.exports = { iniciar, PORTA, DADOS };
