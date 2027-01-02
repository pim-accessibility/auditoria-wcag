'use strict';
// Interface local: recebe as entradas, chama a CLI bin/auditar.js (o motor aprovado, sem alterações)
// e mostra o progresso, os resultados e o histórico. Só escuta em 127.0.0.1.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const JSZip = require('jszip');
const FicheiroHtml = require('../../site/ficheiro-html');
const voiceover = require('../motores/voiceover');
const { motivo } = require('../carregar');
const { gravar } = require('../gravar');
const { limparEnderecos } = require('../segredos');

const RAIZ = path.join(__dirname, '..', '..');
const AUDITAR = path.join(RAIZ, 'bin', 'auditar.js');
const PUBLICO = path.join(__dirname, 'publico');
const SITE = path.join(__dirname, '..', '..', 'site'); // a página dos testes manuais é a mesma que está no GitHub
const Progresso = require('./publico/progresso');
const VERSAO = require(path.join(RAIZ, 'package.json')).version;
const PORTA = Number(process.env.AUDITORIA_PORTA) || 4787;
const DADOS = path.resolve(process.env.AUDITORIA_DADOS || path.join(os.homedir(), 'Auditorias-WCAG'));
const SUBIDAS = path.join(DADOS, '.subidas');
const LIMITE_FICHEIRO = 400 * 1024 * 1024;
const HOSTS = new Set([`127.0.0.1:${PORTA}`, `localhost:${PORTA}`]);

// Os relatórios podem ter dados de clientes: as pastas que a ferramenta cria são só desta pessoa (em Windows, o modo não conta). As que já existem ficam como estão
const PRIVADA = { recursive: true, mode: 0o700 };
fs.mkdirSync(SUBIDAS, PRIVADA);

// ---------- utilitários
const json = (res, codigo, obj) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const erro = (res, codigo, mensagem, campo) => json(res, codigo, { erro: mensagem, campo });
const erroCampo = (campo, mensagem) => Object.assign(new Error(mensagem), { campo }); // campo do formulário a que o erro diz respeito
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
    const m = /^informe-(es|pt)(?:\.(html|pdf|xlsx)|-(anexos)\.pdf|-(auditor)\.html)$/.exec(f);
    if (m) (out[m[1]] = out[m[1]] || {})[m[2] || m[3] || m[4]] = f;
  }
  return out;
}
// A mesma ficha que a página do GitHub recebe, para as duas mostrarem o resultado da mesma maneira. Uma por cada língua com relatório
function ficha(meta, r, rel, idioma) {
  const e = meta.entrada || {}, f = rel[idioma] || {}, feita = meta.estado === 'concluida', local = (u) => !u || /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u);
  const paginas = (r && r.paginas) || [], nome = (p) => (local(p.url) ? p.nombre : p.url);
  const rec = meta.recuperavel, guardadas = rec ? ` ${rec.feitas === 1 && rec.total === 1 ? 'A página analisada ficou guardada' : `Ficaram guardadas ${rec.feitas} de ${rec.total} páginas analisadas`}: pode gerar o relatório com o que foi analisado.` : '';
  const erros = { cancelada: `Foi cancelada.${guardadas}`, interrompida: `Foi interrompida antes de acabar.${guardadas || ' Inicie-a de novo.'}` };
  // O relatório do auditor existe desde a 0.12.0: nas anteriores não falta
  const v = String(meta.versao || '').split('.').map(Number), esperados = ['pdf', 'xlsx', ...(v[0] > 0 || v[1] >= 12 ? ['auditor'] : [])];
  return {
    id: meta.id, projeto: meta.projeto, inicio: meta.criada, criada: meta.terminada || meta.criada, terminada: meta.terminada, idioma, estado: feita && !r ? 'erro' : meta.estado,
    erro: erros[meta.estado] || (feita && !r ? 'Os resultados já não estão na pasta da auditoria.' : meta.erro ? (guardadas ? `${meta.erro.replace(/[\s.]*$/, '.')}${guardadas}` : meta.erro) : ''),
    urls: paginas.length ? paginas.map(nome) : [...(e.urls || []), ...(e.ficheiros ? [e.ficheiros.nome] : [])],
    resumen: r ? r.resumen : null, falhadas: paginas.filter((p) => p.falha).map((p) => ({ url: nome(p), motivo: p.falha.codigo ? motivo(p.falha, 'pt') : String(p.falha) })),
    ficheiros: { ...f, zip: 'relatorio.zip' }, emFalta: feita && f.html ? esperados.filter((x) => !f[x]) : []
  };
}
// Uma auditoria que não chegou ao fim pode ter páginas já analisadas: { feitas, total }. O ficheiro pode ser grande: só se volta a ler se mudar
const parciais = new Map();
function recuperavel(dir, meta) {
  if (!['cancelada', 'interrompida', 'erro'].includes(meta.estado)) return null;
  const f = path.join(dir, 'parcial.json'); let s; try { s = fs.statSync(f); } catch (e) { parciais.delete(f); return null; }
  const k = `${s.mtimeMs}|${s.size}`, antes = parciais.get(f); if (antes && antes.k === k) return antes.r;
  const l = lerJson(f), r = l && Array.isArray(l.porPagina) && Array.isArray(l.paginas) && l.porPagina.length ? { feitas: l.porPagina.length, total: l.paginas.length } : null;
  parciais.set(f, { k, r }); return r;
}
function ilegivel(id, dir) {
  let criada = ''; try { criada = fs.statSync(path.join(dir, 'auditoria.json')).mtime.toISOString(); } catch (e) { /* sem data */ }
  const meta = { id, projeto: id, criada, estado: 'ilegivel', ilegivel: true, idioma: 'pt', erro: `Não foi possível ler os dados desta auditoria. Os ficheiros continuam na pasta ${dir}.` };
  return { ...meta, pasta: dir, relatorios: {}, resumen: null, evidencias: { guardadas: 0, total: 0 }, fichas: [{ ...ficha(meta, null, {}, 'pt'), ficheiros: {}, ilegivel: true, manuais: false }] };
}
function auditoria(id) {
  const dir = path.join(DADOS, id);
  const lida = lerJson(path.join(dir, 'auditoria.json'));
  // Estragado ou de outra coisa: a pasta aparece na lista, para não parecer que se perdeu, mas sem nada que se possa fazer com ela
  if (!lida || typeof lida !== 'object' || Array.isArray(lida)) return fs.existsSync(path.join(dir, 'auditoria.json')) ? ilegivel(id, dir) : null;
  const meta = { ...lida, id, recuperavel: recuperavel(dir, lida) };
  const r = lerJson(path.join(dir, 'resultados.json'));
  const ev = lerJson(path.join(dir, 'evidencias', 'indice.json'), {}), rel = relatorios(dir), linguas = [...new Set([meta.idioma, 'es', 'pt'])].filter((l) => (rel[l] || {}).html);
  return {
    fichas: (linguas.length ? linguas : [meta.idioma || 'es']).map((l) => ({ ...ficha(meta, r, rel, l), manuais: fs.existsSync(path.join(dir, 'validacao.json')) })),
    ...meta, pasta: dir, relatorios: rel,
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
  gravar(f, JSON.stringify(m, null, 1));
  return m;
}
// Restos de uma utilização anterior: auditorias a meio (por exemplo, computador desligado) e carregamentos por usar.
// Só depois de ter a porta: uma segunda instância não mexe no trabalho da primeira.
function arrumar() {
  for (const a of historico()) if (a.estado === 'em-curso') gravarMeta(a.id, { estado: 'interrompida' });
  for (const d of fs.readdirSync(SUBIDAS)) apagarSubida(d);
}
function apagarSubida(id) { if (/^[a-f0-9]{18}$/.test(id || '')) try { fs.rmSync(path.join(SUBIDAS, id), { recursive: true, force: true }); } catch (e) { /* fica para o próximo arranque */ } }

// ---------- trabalho em curso (um de cada vez) e eventos em direto
let trabalho = null, aFechar = false;
const clientes = new Set();
function emitir(tipo, dados) { const msg = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`; for (const c of clientes) c.write(msg); }
const resumoTrabalho = (t = trabalho) => t && { id: t.id, tipo: t.tipo, idioma: t.idioma, estado: t.estado, progresso: t.progresso, inicio: t.inicio, projeto: t.projeto, paginas: t.paginas || null };

// Ocupa o lugar de imediato, sem esperas pelo meio: dois pedidos simultâneos nunca passam os dois
function reservar(dados) {
  if (trabalho || aFechar) return null;
  trabalho = { id: null, projeto: '', ...dados, filho: null, estado: 'em-curso', progresso: { fase: 'inicio' }, inicio: new Date().toISOString(), linhas: [] };
  return trabalho;
}
function libertar(t) { if (trabalho === t) { trabalho = null; emitir('estado', null); } }

function executar(t, { id, tipo, idioma, projeto, args }) {
  const dir = path.join(DADOS, id);
  const log = fs.createWriteStream(path.join(dir, 'auditoria.log'), { flags: 'a' });
  log.on('error', () => {}); // a pasta pode ter sido apagada à mão
  log.write(`\n=== ${new Date().toISOString()} · ${tipo} · node bin/auditar.js ${args.map((a, i) => limparEnderecos(args[i - 1] === '--login' ? a.split(/[?#]/)[0] : a)).join(' ')}\n`);
  const filho = spawn(process.execPath, [AUDITAR, ...args], { cwd: RAIZ, env: { ...process.env, AUDITAR_PROGRESO: '1' }, windowsHide: true });
  Object.assign(t, { id, tipo, idioma, projeto, filho });
  emitir('estado', resumoTrabalho());
  filho.stdin.on('error', () => {}); // o processo pode sair antes de ler
  // Cada canal tem o seu resto: uma linha a meio num não se cola à do outro
  const restos = { out: '', err: '' };
  const tratar = (canal, texto) => {
    const partes = (restos[canal] + texto).split(/\r?\n/); restos[canal] = partes.pop();
    for (const crua of partes) {
      const l = crua.startsWith('@@PROGRESO ') ? crua : limparEnderecos(crua); // as linhas vão para o registo
      if (l.startsWith('@@PROGRESO ')) {
        try { t.progresso = JSON.parse(l.slice(11)); t.paginas = Progresso.paginasDe(t.progresso) || t.paginas; emitir('progresso', t.progresso); } catch (e) { /* linha incompleta */ }
      } else if (l.trim()) {
        log.write(l + '\n'); t.linhas.push(l); if (t.linhas.length > 400) t.linhas.shift();
        emitir('linha', l);
      }
    }
  };
  // setEncoding: um carácter partido entre dois blocos não se estraga
  for (const [canal, s] of [['out', filho.stdout], ['err', filho.stderr]]) { s.setEncoding('utf8'); s.on('data', (d) => tratar(canal, d)); }
  filho.on('error', (e) => tratar('err', `Erro: ${e.message}\n`));
  filho.on('close', (codigo) => {
    for (const canal of ['out', 'err']) if (restos[canal].trim()) tratar(canal, '\n');
    const cancelado = t.cancelado;
    const estado = cancelado ? 'cancelada' : codigo === 0 ? 'concluida' : 'erro';
    const ultimo = t.linhas.filter((l) => /Erro/.test(l)).pop() || t.linhas[t.linhas.length - 1] || '';
    try {
      if (tipo === 'auditoria') gravarMeta(id, { estado, terminada: new Date().toISOString(), erro: estado === 'erro' ? ultimo : undefined });
      else if (tipo === 'recuperar') {
        // Se correu bem, passa a ser uma auditoria como as outras; o resumo dos resultados diz que está incompleta. Se não, continua como estava
        if (estado === 'concluida') gravarMeta(id, { estado, recuperada: true, terminada: new Date().toISOString(), erro: undefined, ultimaRegeneracao: undefined });
        else if (estado === 'erro') gravarMeta(id, { ultimaRegeneracao: { idioma, estado, data: new Date().toISOString(), erro: ultimo } });
      } else gravarMeta(id, { ultimaRegeneracao: { idioma, estado, data: new Date().toISOString(), erro: estado === 'erro' ? ultimo : undefined } });
    } catch (e) { console.error(`Não foi possível gravar o estado de ${id}: ${e.message}`); }
    log.end(`=== fim: ${estado} (código ${codigo})\n`);
    t.estado = estado;
    if (trabalho === t) trabalho = null;
    emitir('fim', { ...resumoTrabalho(t), erro: estado === 'erro' ? ultimo : null, auditoria: auditoria(id) });
  });
}
// Descendentes de um processo (macOS e Linux). Os browsers têm grupo próprio: não basta matar o grupo do processo
function descendentes(pid) {
  const filhos = new Map(), out = [];
  for (const l of execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8', timeout: 3000 }).trim().split('\n')) { const [p, pai] = l.trim().split(/\s+/).map(Number); if (!filhos.has(pai)) filhos.set(pai, []); filhos.get(pai).push(p); }
  const ver = (p) => { for (const f of filhos.get(p) || []) { out.push(f); ver(f); } }; ver(pid);
  return out;
}
function forcar(filho) {
  if (process.platform === 'win32') { spawn('taskkill', ['/pid', String(filho.pid), '/T', '/F'], { windowsHide: true }).on('error', () => filho.kill()); return; }
  // A lista tira-se antes de matar o pai: depois já não se sabe de quem são
  let l = []; try { l = descendentes(filho.pid); } catch (e) { /* sem ps: mata só o processo */ }
  for (const p of [filho.pid, ...l]) try { process.kill(p, 'SIGKILL'); } catch (e) { /* já saiu */ }
}
// Pede ao processo que saia e, se não sair dentro do prazo, mata-o com os descendentes. A Promise termina quando ele sair
const PRAZO_PARAR = 5000, paragens = new WeakMap();
function parar(filho) {
  if (!filho || filho.exitCode !== null || filho.signalCode) return Promise.resolve();
  if (!paragens.has(filho)) paragens.set(filho, new Promise((ok) => {
    const t = setTimeout(() => forcar(filho), PRAZO_PARAR), fim = setTimeout(ok, PRAZO_PARAR * 2);
    filho.once('exit', () => { clearTimeout(t); clearTimeout(fim); ok(); });
    if (process.platform === 'win32') forcar(filho); else filho.kill('SIGTERM'); // o Windows não tem SIGTERM: a árvore mata-se logo
  }));
  return paragens.get(filho);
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
  const htmls = (d) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => !e.isDirectory() && /\.html?$/i.test(e.name)).map((e) => e.name);
  pastas.sort((a, b) => a.prof - b.prof);
  if (paginasDef && paginasDef.paginas && paginasDef.paginas.length) {
    const primeira = String(paginasDef.paginas[0].caminho || paginasDef.paginas[0].ruta || '').split(/[#?]/)[0];
    const r = pastas.find(({ d }) => primeira && fs.existsSync(path.join(d, primeira)));
    if (r) return r.d;
    throw erroCampo('paginas', `A lista de vistas indica «${primeira}», mas esse ficheiro não existe no que foi carregado.`);
  }
  // A pasta com HTML mais próxima da raiz; um index.html só desempata pastas ao mesmo nível
  const comHtml = pastas.map((p) => ({ ...p, nomes: htmls(p.d) })).filter((p) => p.nomes.length);
  if (comHtml.length) return (comHtml.find((p) => p.prof === comHtml[0].prof && p.nomes.includes('index.html')) || comHtml[0]).d;
  throw erroCampo('ficheiro', 'Não encontrei nenhum ficheiro HTML no que foi carregado.');
}
async function extrairZip(ficheiro, destino) {
  let zip; try { zip = await JSZip.loadAsync(fs.readFileSync(ficheiro)); } catch (e) { throw erroCampo('ficheiro', 'Não foi possível abrir o ficheiro ZIP: está danificado ou protegido.'); }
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

async function novaAuditoria(corpo, t) {
  const urls = (Array.isArray(corpo.urls) ? corpo.urls : []).map((u) => String(u).trim()).filter(Boolean);
  for (const u of urls) { let ok = false; try { ok = /^https?:$/.test(new URL(u).protocol); } catch (e) { /* inválido */ } if (!ok) throw erroCampo('urls', `URL inválido: ${u}. Use endereços que comecem por http:// ou https://.`); }
  const subida = corpo.subida && idValido(corpo.subida) ? path.join(SUBIDAS, corpo.subida) : null;
  if (subida && !fs.existsSync(subida)) throw erroCampo('ficheiro', 'Os ficheiros carregados já não estão disponíveis. Volte a carregá-los.');
  if (!urls.length && !subida) throw erroCampo('urls', 'Indique pelo menos um URL ou carregue uma pasta, um ficheiro ZIP ou um ficheiro HTML.');
  const idioma = corpo.idioma === 'pt' ? 'pt' : 'es';
  let comLogin = null;
  if (corpo.login) {
    if (!urls.length) throw erroCampo('urls', 'O login só se usa com endereços. Indique pelo menos um URL da área privada.');
    comLogin = { url: String(corpo.login.url || '').trim() };
    if (comLogin.url) { let ok = false; try { ok = /^https?:$/.test(new URL(comLogin.url).protocol); } catch (e) { /* inválido */ } if (!ok) throw erroCampo('login-url', 'O endereço da página de login é inválido. Tem de começar por http:// ou https://.'); }
  }
  let paginasDef = null;
  if (corpo.paginas) {
    try { paginasDef = typeof corpo.paginas === 'string' ? JSON.parse(corpo.paginas) : corpo.paginas; } catch (e) { throw erroCampo('paginas', 'A lista de vistas não é um JSON válido.'); }
    if (!paginasDef || !Array.isArray(paginasDef.paginas)) throw erroCampo('paginas', 'A lista de vistas tem de ter a propriedade «paginas» (ver exemplos/vistas.json).');
    if (!subida) throw erroCampo('paginas', 'A lista de vistas só se usa com uma pasta, um ZIP ou um ficheiro HTML carregado.');
  }
  const projeto = String(corpo.projeto || (paginasDef && paginasDef.projeto) || corpo.nomeEntrada || (urls[0] && new URL(urls[0]).hostname) || 'Auditoria').slice(0, 120);
  const agora = new Date();
  const carimbo = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}_${String(agora.getHours()).padStart(2, '0')}${String(agora.getMinutes()).padStart(2, '0')}`;
  let id = `${carimbo}_${slug(projeto)}`; for (let k = 2; fs.existsSync(path.join(DADOS, id)); k++) id = `${carimbo}_${slug(projeto)}-${k}`;
  const dir = path.join(DADOS, id);
  fs.mkdirSync(dir, PRIVADA);

  const args = [];
  const entrada = { urls, ficheiros: null, ...(comLogin ? { login: true } : {}) };
  try {
    if (subida) {
      const destino = path.join(dir, 'entrada');
      const ficheiros = fs.readdirSync(subida);
      if (ficheiros.length === 1 && /\.zip$/i.test(ficheiros[0]) && fs.statSync(path.join(subida, ficheiros[0])).isFile()) {
        const n = await extrairZip(path.join(subida, ficheiros[0]), destino);
        entrada.ficheiros = { tipo: 'zip', nome: ficheiros[0], n };
      } else {
        // Um HTML sozinho: confirma que o é e grava-o em UTF-8, a codificação com que será servido
        if (ficheiros.length === 1 && FicheiroHtml.EXTENSAO.test(ficheiros[0])) {
          const f = path.join(subida, ficheiros[0]), r = FicheiroHtml.validar(fs.readFileSync(f), ficheiros[0]);
          if (r.erro) throw erroCampo('ficheiro', r.erro);
          fs.writeFileSync(f, r.texto);
        }
        fs.renameSync(subida, destino);
        entrada.ficheiros = { tipo: ficheiros.length === 1 && /\.html?$/i.test(ficheiros[0]) ? 'html' : 'pasta', nome: ficheiros.length === 1 && FicheiroHtml.EXTENSAO.test(ficheiros[0]) ? ficheiros[0] : corpo.nomeEntrada || ficheiros[0], n: contar(destino) };
      }
      fs.rmSync(subida, { recursive: true, force: true });
      const raiz = procurarRaiz(destino, paginasDef);
      entrada.raiz = path.relative(dir, raiz).split(path.sep).join('/');
      args.push('--pasta', raiz);
      if (paginasDef) { fs.writeFileSync(path.join(dir, 'paginas.json'), JSON.stringify(paginasDef, null, 1)); args.push('--paginas', path.join(dir, 'paginas.json')); }
    }
    for (const u of urls) args.push('--url', u);
    args.push('--idioma', idioma, '--saida', dir, '--projeto', projeto);
    if (comLogin) { args.push('--login'); if (comLogin.url) args.push(comLogin.url); }
    if (corpo.evidencias === false) args.push('--sem-evidencias');
    if (corpo.leitor === false) args.push('--sem-leitor');
    if (corpo.voiceover === true) args.push('--com-voiceover');
    if (t.cancelado) throw new Error('A auditoria foi cancelada.'); // cancelada enquanto se preparavam os ficheiros
    gravarMeta(id, { id, projeto, criada: agora.toISOString(), estado: 'em-curso', idioma, entrada, evidencias: corpo.evidencias !== false, versao: VERSAO });
    executar(t, { id, tipo: 'auditoria', idioma, projeto, args });
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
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
    fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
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
  if (req.method === 'GET' && /^\/(validar\.js|validar\.css|validacao-nucleo\.js|ficheiro-html\.js|acompanhar\.js|comum\.js|estilos\.css|testes\.json|criterios\.json|vendor\/exceljs\.min\.js)$/.test(p)) return enviarFicheiro(res, path.join(SITE, ...p.slice(1).split('/')));
  if (req.method === 'GET' && /^\/(app\.js|progresso\.js|local\.css)$/.test(p)) return enviarFicheiro(res, path.join(PUBLICO, p.slice(1)));

  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (p === '/api/identidade') return json(res, 200, { app: 'auditoria-wcag', versao: VERSAO, pid: process.pid });
  if (p === '/api/estado') return json(res, 200, { trabalho: resumoTrabalho(), linhas: trabalho ? trabalho.linhas.slice(-200) : [], dados: DADOS, versao: VERSAO, voiceover: voiceover.estado() });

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
    fs.mkdirSync(path.join(SUBIDAS, id), PRIVADA);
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
      if (!fs.existsSync(base)) return erro(res, 404, 'Carregamento desconhecido.');
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      fs.writeFileSync(alvo, corpo);
      return json(res, 200, { ok: true });
    } catch (e) { apagarSubida(m[1]); return erro(res, 413, e.message, 'ficheiro'); }
  }
  m = /^\/api\/subidas\/([a-f0-9]{18})$/.exec(p);
  if (m && req.method === 'DELETE') { apagarSubida(m[1]); return json(res, 200, { ok: true }); }

  if (p === '/api/auditorias' && req.method === 'GET') return json(res, 200, { auditorias: historico(), dados: DADOS });
  if (p === '/api/auditorias' && req.method === 'POST') {
    let corpo = null, t = null, falha = null, id;
    try {
      corpo = JSON.parse((await lerCorpo(req)).toString('utf8') || '{}');
      t = reservar({ tipo: 'auditoria', idioma: corpo.idioma === 'pt' ? 'pt' : 'es', projeto: String(corpo.projeto || '').slice(0, 120) });
      if (!t) throw Object.assign(new Error('Já há uma auditoria em curso. Espere que termine ou cancele-a.'), { codigo: 409 });
      id = await novaAuditoria(corpo, t);
    } catch (e) { falha = e; if (t) libertar(t); }
    if (corpo) apagarSubida(corpo.subida); // já copiada para a auditoria, ou inútil: cada tentativa volta a carregar
    return falha ? erro(res, falha.codigo || 400, falha.message, falha.campo) : json(res, 200, { id });
  }
  m = /^\/api\/auditorias\/([^/]+)$/.exec(p);
  if (m && req.method === 'GET') { const a = idValido(m[1]) && auditoria(m[1]); return a ? json(res, 200, a) : erro(res, 404, 'Auditoria não encontrada.'); }
  m = /^\/api\/auditorias\/([^/]+)\/regenerar$/.exec(p);
  if (m && req.method === 'POST') {
    if (trabalho) return erro(res, 409, 'Já há um trabalho em curso. Espere que termine.');
    const a = idValido(m[1]) && auditoria(m[1]);
    if (!a) return erro(res, 404, 'Auditoria não encontrada.');
    if (a.ilegivel) return erro(res, 400, 'Não foi possível ler os dados desta auditoria.');
    if (!fs.existsSync(path.join(a.pasta, 'brutos.json'))) return erro(res, 400, 'Esta auditoria não tem resultados brutos para regenerar.');
    const corpo = JSON.parse((await lerCorpo(req)).toString('utf8') || '{}');
    const idioma = corpo.idioma === 'pt' ? 'pt' : 'es';
    const t = reservar({ id: a.id, tipo: 'regenerar', idioma, projeto: a.projeto });
    if (!t) return erro(res, 409, 'Já há um trabalho em curso. Espere que termine.');
    try { executar(t, { id: a.id, tipo: 'regenerar', idioma, projeto: a.projeto, args: ['--regenerar', path.join(a.pasta, 'resultados.json'), '--idioma', idioma] }); } catch (e) { libertar(t); throw e; }
    return json(res, 200, { id: a.id });
  }
  // Gerar o relatório de uma auditoria que não chegou ao fim, com as páginas já analisadas
  m = /^\/api\/auditorias\/([^/]+)\/recuperar$/.exec(p);
  if (m && req.method === 'POST') {
    if (trabalho) return erro(res, 409, 'Já há um trabalho em curso. Espere que termine.');
    const a = idValido(m[1]) && auditoria(m[1]);
    if (!a) return erro(res, 404, 'Auditoria não encontrada.');
    if (!a.recuperavel) return erro(res, 400, 'Esta auditoria não tem páginas analisadas para recuperar.');
    const idioma = a.idioma === 'pt' ? 'pt' : 'es', t = reservar({ id: a.id, tipo: 'recuperar', idioma, projeto: a.projeto });
    if (!t) return erro(res, 409, 'Já há um trabalho em curso. Espere que termine.');
    try { executar(t, { id: a.id, tipo: 'recuperar', idioma, projeto: a.projeto, args: ['--recuperar', a.pasta, '--idioma', idioma] }); } catch (e) { libertar(t); throw e; }
    return json(res, 200, { id: a.id });
  }
  // «Já entrei»: a auditoria está à espera do login na janela do Chrome
  if (req.method === 'POST' && p === '/api/trabalho/continuar') {
    if (!trabalho || !trabalho.filho || trabalho.cancelado || (trabalho.progresso || {}).fase !== 'login') return erro(res, 409, 'A auditoria não está à espera do login.');
    trabalho.progresso = { fase: 'login-verificar' }; emitir('progresso', trabalho.progresso); // um segundo clique já não conta
    trabalho.filho.stdin.write('\n');
    return json(res, 200, { ok: true });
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

  // Tudo num ZIP, como na página do GitHub: relatórios e capturas. Faz-se na altura, sem ocupar espaço na pasta
  m = /^\/historico\/([^/]+)\/relatorio\.zip$/.exec(p);
  if (m && req.method === 'GET') {
    const dir = idValido(m[1]) ? path.join(DADOS, m[1]) : null; let nomes = [];
    try { nomes = [...fs.readdirSync(dir).filter((n) => /^informe-[\w-]+\.(html|pdf|xlsx)$/.test(n)), ...(fs.existsSync(path.join(dir, 'evidencias')) ? fs.readdirSync(path.join(dir, 'evidencias')).filter((n) => /\.jpg$/.test(n)).map((n) => `evidencias/${n}`) : [])]; } catch (e) { /* não existe */ }
    if (!nomes.length) return erro(res, 404, 'Auditoria não encontrada.');
    const zip = new JSZip(); for (const n of nomes) zip.file(n, await fs.promises.readFile(path.join(dir, n)), { compression: /\.(jpg|xlsx)$/.test(n) ? 'STORE' : 'DEFLATE' });
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="auditoria-${m[1]}.zip"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    zip.generateNodeStream({ streamFiles: true }).on('error', () => res.destroy()).pipe(res); return;
  }
  // Relatórios e evidências de uma auditoria do histórico
  m = /^\/historico\/([^/]+)\/(.+)$/.exec(p);
  if (m && req.method === 'GET') {
    const [, id, rel] = m;
    if (!idValido(id) || !/^(validacao\.json|informe-(es|pt)(\.(html|pdf|xlsx)|-anexos\.pdf|-auditor\.html)|evidencias\/p\d+-\d+\.jpg)$/.test(rel)) return erro(res, 404, 'Ficheiro não encontrado.');
    const descarregar = url.searchParams.has('descarregar') ? `${id}_${rel}` : null;
    return enviarFicheiro(res, path.join(DADOS, id, ...rel.split('/')), { descarregar });
  }
  return erro(res, 404, 'Não encontrado.');
}

const servidor = http.createServer((req, res) => { tratar(req, res).catch((e) => { try { erro(res, 500, e.message); } catch (x) { /* resposta já enviada */ } }); });
// Só sai depois de a auditoria em curso sair: um processo órfão continuaria a analisar
function encerrar() {
  if (aFechar) return; aFechar = true;
  const paragem = trabalho ? (trabalho.cancelado = true, parar(trabalho.filho)) : Promise.resolve();
  servidor.close(); // liberta já a porta para uma nova abertura
  for (const c of clientes) { c.write('event: encerrar\ndata: {}\n\n'); c.end(); }
  const minimo = new Promise((ok) => setTimeout(ok, 600)); // tempo para a resposta chegar à página
  Promise.all([paragem, minimo]).then(() => setTimeout(() => process.exit(0), 200));
}

function iniciar() {
  return new Promise((ok, falha) => {
    servidor.once('error', falha);
    servidor.listen(PORTA, '127.0.0.1', () => { try { arrumar(); } catch (e) { console.error('Não foi possível arrumar os dados anteriores:', e.message); } ok({ url: `http://127.0.0.1:${PORTA}/`, dados: DADOS }); });
  });
}

module.exports = { iniciar, procurarRaiz, PORTA, DADOS };
