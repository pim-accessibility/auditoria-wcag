#!/usr/bin/env node
'use strict';
// auditar: auditoria WCAG 2.2 A/AA assistida. Interface em português; relatório em espanhol por omissão.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { chromium } = require('playwright');
const { chromeDisponivel } = require('../src/chrome');
const servidor = require('../src/servidor');
const qualweb = require('../src/motores/qualweb');
const navegador = require('../src/motores/navegador');
const { consolidar, navVazio, qwVazio, migrarIds } = require('../src/consolidar');
const html = require('../src/informe/html');
const excel = require('../src/informe/excel');
const pdf = require('../src/informe/pdf');
const { dadosValidacao } = require('../src/informe/validacao');
const auditor = require('../src/informe/auditor');
const versiones = require('../src/versiones');
const TEXTOS = require('../src/informe/textos');
const evidencias = require('../src/evidencias');
const cookies = require('../src/cookies');
const voiceover = require('../src/motores/voiceover');
const carregar = require('../src/carregar');
const login = require('../src/login');
const nvda = require('../src/motores/nvda');
const { capacidad, limitador } = require('../src/paralelo');
const { gravar } = require('../src/gravar');

// Eventos de progresso legíveis pela interface local (só quando AUDITAR_PROGRESO=1)
const progreso = (ev) => { if (process.env.AUDITAR_PROGRESO === '1') console.log('@@PROGRESO ' + JSON.stringify(ev)); };

const MAX_PARALELO = 8, MAX_LOTES = 20;
const AJUDA = `
Uso: auditar [opções]

Entrada (escolher uma):
  --url <url>              Página a avaliar (pode repetir-se)
  --html <ficheiro.html>   Ficheiro HTML; a pasta é servida localmente para carregar CSS, JS e imagens
  --html-texto <ficheiro>  Avalia o código HTML tal como está, sem recursos externos (contraste pouco fiável)
  --pasta <pasta>          Pasta de um protótipo; com --paginas indica as vistas, sem --paginas usa todos os .html

Opções:
  --paginas <ficheiro.json> Lista de páginas e sessão (ver exemplos/vistas.json)
  --login [url]            Páginas privadas (--url): abre uma janela do Chrome para fazer o login à mão e usa essa sessão.
                           Sem endereço, abre a primeira página. A palavra-passe não é lida e a sessão não se grava
  --idioma es|pt           Língua do relatório (por omissão: es)
  --saida <pasta>          Pasta dos resultados (por omissão: ./relatorio-AAAA-MM-DD-HHMM)
  --formatos html,pdf,xlsx Formatos a gerar (por omissão: os três)
  --projeto <nome>         Nome do projeto no relatório
  --sem-evidencias         Não guarda as capturas de ecrã dos problemas
  --manter-cookies         Não fecha o aviso de cookies antes da análise
  --sem-leitor             Não corre o leitor de ecrã virtual
  --nvda <ficheiro.json>   Junta ao relatório a leitura feita pelo NVDA (scripts/nvda/ler.js, em Windows)
  --voiceover <ficheiro>   Junta a leitura feita pelo VoiceOver (scripts/voiceover/ler.js, em Mac)
  --com-voiceover          Lê as páginas com o VoiceOver deste Mac, depois da análise. Ocupa o ecrã e fala em voz alta
  --paralelo <n>           Lugares de análise em paralelo, de 1 a ${MAX_PARALELO} (por omissão: conforme a máquina, ou variável
                           AUDITAR_PARALELO). Os resultados são os mesmos; 1 analisa uma página de cada vez
  --chrome <caminho>       Chrome/Chromium a usar (ou variável CHROME_PATH)
  --regenerar <resultados.json>  Volta a consolidar e gerar os relatórios sem repetir a análise
                           (noutra língua, ou depois de mudar as regras sensíveis ou os descartes)
  --lote <k>/<n>           Só análise: reparte os endereços (--url) por n lotes, analisa o lote k e grava lote.json
                           na pasta de --saida, sem relatórios. Cada lote pode correr numa máquina diferente
  --juntar <pasta>         Junta os lotes que estão na pasta ou nas suas subpastas e gera o resultado como o de uma
                           execução única. As páginas de um lote em falta aparecem como não analisadas
  --recuperar <pasta>      Gera os relatórios de uma auditoria que parou a meio, com as páginas que já tinham sido analisadas
                           (ficheiro parcial.json da pasta). As outras aparecem como não analisadas
  --ajuda                  Mostra esta ajuda

A ferramenta nunca declara um critério como conforme: a validação final é do auditor.
`;

const FORMATOS = ['html', 'pdf', 'xlsx'];
const ESCALAS = { base: 9001, 'zoom-200': 9002, 'texto-200': 9003, espaciado: 9004 };

function args(argv) {
  const o = { url: [], formatos: FORMATOS, idioma: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    switch (a) {
      case '--url': o.url.push(v); i++; break;
      case '--html': o.html = v; i++; break;
      case '--html-texto': o.htmlTexto = v; i++; break;
      case '--pasta': o.pasta = v; i++; break;
      case '--paginas': o.paginas = v; i++; break;
      case '--login': { const tem = v && !v.startsWith('--'); o.login = tem ? v : true; if (tem) i++; break; }
      case '--idioma': o.idioma = v; i++; break;
      case '--saida': o.saida = v; i++; break;
      case '--formatos': o.formatos = [...new Set(String(v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))]; i++; break;
      case '--projeto': o.projeto = v; i++; break;
      case '--chrome': o.chrome = v; i++; break;
      case '--regenerar': o.regenerar = v; i++; break;
      case '--sem-evidencias': o.semEvidencias = true; break;
      case '--nvda': o.nvda = v; i++; break;
      case '--voiceover': o.voiceover = v; i++; break;
      case '--paralelo': o.paralelo = Number(v); if (!/^\d+$/.test(v || '') || o.paralelo < 1 || o.paralelo > MAX_PARALELO) throw new Error(`--paralelo: indique um número inteiro de 1 a ${MAX_PARALELO}.`); i++; break;
      case '--lote': { const m = /^(\d+)\/(\d+)$/.exec(v || ''); o.lote = m && { k: +m[1], n: +m[2] }; if (!m || o.lote.k < 1 || o.lote.k > o.lote.n || o.lote.n > MAX_LOTES) throw new Error(`--lote: indique k/n, por exemplo 2/3, com n até ${MAX_LOTES}.`); i++; break; }
      case '--juntar': if (!v || v.startsWith('--')) throw new Error('--juntar: indique a pasta com os lotes.'); o.juntar = v; i++; break;
      case '--recuperar': if (!v || v.startsWith('--')) throw new Error('--recuperar: indique a pasta da auditoria que parou.'); o.recuperar = v; i++; break;
      case '--manter-cookies': o.manterCookies = true; break;
      case '--com-voiceover': o.comVoiceover = true; break;
      case '--sem-leitor': o.semLeitor = true; break;
      case '--ajuda': case '-h': case '--help': o.ajuda = true; break;
      default: throw new Error(`Opção desconhecida: ${a}`);
    }
  }
  const maus = o.formatos.filter((f) => !FORMATOS.includes(f));
  if (maus.length || !o.formatos.length) throw new Error(`Formato não suportado: ${maus.join(', ') || '(vazio)'}. Use ${FORMATOS.join(', ')}.`);
  // Um lote só leva endereços: a sessão e os ficheiros locais não saem da máquina onde estão
  if (o.lote && (o.html || o.htmlTexto || o.pasta || o.paginas || !o.url.length)) throw new Error('--lote só funciona com endereços (--url).');
  if (o.juntar && (o.lote || o.regenerar || o.url.length || o.html || o.htmlTexto || o.pasta)) throw new Error('--juntar não se combina com --lote, --regenerar nem com páginas: elas vêm dos lotes.');
  if (o.recuperar && (o.lote || o.juntar || o.regenerar || o.login || o.comVoiceover || o.saida || o.url.length || o.html || o.htmlTexto || o.pasta)) throw new Error('--recuperar não se combina com --saida, --lote, --juntar, --regenerar, --login, --com-voiceover nem com páginas: usa o que ficou na pasta.');
  if (o.login) {
    if (!o.url.length || o.juntar || o.regenerar) throw new Error('--login só funciona com endereços (--url).');
    if (o.lote) throw new Error('--login não se combina com --lote: a sessão não sai da máquina onde está.');
    if (o.login !== true && !/^https?:\/\//i.test(o.login)) throw new Error('--login: use um endereço que comece por http:// ou https://.');
  }
  if (o.idioma && !Object.hasOwn(TEXTOS, o.idioma)) throw new Error('Idioma não suportado: use es ou pt.');
  return o;
}

function listarHtml(dir, base = dir, prof = 0, out = []) {
  if (prof > 3) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listarHtml(p, base, prof + 1, out);
    else if (/\.html?$/i.test(e.name)) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

async function capturarSessao(base, sessao, chrome) {
  const b = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  try {
    const p = await b.newPage();
    await p.goto(new URL(sessao.pagina, base).href, { waitUntil: 'load' });
    await p.evaluate(sessao.script);
    await p.waitForTimeout(500);
    return await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  } finally { await b.close(); }
}

// Relatórios desta geração por terminar: cada função apaga o que se escreveu e repõe o anterior
const porDesfazer = new Set();

// O que já ficou guardado desta auditoria, para quem a cancela saber que o pode recuperar: { saida, feitas, total }
let guardado = null;
const comoRecuperar = () => (guardado && guardado.feitas ? `Ficaram guardadas ${guardado.feitas} de ${guardado.total} página(s) já analisadas. Para gerar o relatório com elas: node bin/auditar.js --recuperar "${guardado.saida}"` : '');

// Cancelar: sai logo, de forma síncrona, para nada mais começar (o Playwright só fecharia os browsers, e cada motor voltaria a tentar).
// Ao sair, o próprio Playwright mata os seus browsers e apaga as pastas temporárias; o servidor local acaba com o processo.
const SINAIS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
function tratarSinais() {
  for (const [s, codigo] of Object.entries(SINAIS)) process.on(s, () => {
    for (const fn of porDesfazer) try { fn(); } catch (e) { /* sai na mesma */ }
    try { console.error(`\nCancelado: não foram gerados relatórios.${guardado && guardado.feitas ? ` ${comoRecuperar()}` : ''}`); } catch (e) { /* terminal fechado */ }
    process.exit(codigo);
  });
}

// Relatórios com o nome da língua (informe-es.html, informe-pt.pdf…) para os dois poderem coexistir na mesma pasta
// Cada formato é independente: a falha de um não impede os outros. Devolve as falhas: [{ formato, motivo }]
async function gerarRelatorios({ datos, paginas, idioma, proyecto, fecha, vers, saida, formatos, chrome, configTexto, navegador: browser, geradores = { html, pdf, excel, auditor }, migracao }) {
  const ev = evidencias.leer(saida), falhas = [], obsoletos = [];
  const ruta = (ext) => path.join(saida, `informe-${idioma}.${ext}`), anexos = path.join(saida, `informe-${idioma}-anexos.pdf`), doAuditor = path.join(saida, `informe-${idioma}-auditor.html`);
  progreso({ fase: 'informes', idioma });
  // Um ficheiro incompleto ou de uma geração anterior não pode passar pelo atual. Se a geração falhar, o anterior fica guardado como informe-xx.anterior.ext
  const tentar = async (formato, fn) => {
    // O PDF são dois ficheiros, o relatório e os anexos: guardam-se, repõem-se e apagam-se juntos
    const ficheiros = (formato === 'pdf' ? [ruta('pdf'), anexos] : formato === 'auditor' ? [doAuditor] : [ruta(formato)]).map((f) => ({ f, anterior: f.replace(/\.(\w+)$/, '.anterior.$1'), havia: fs.existsSync(f), guardado: false }));
    const limpar = () => { for (const x of ficheiros) if (!x.havia || x.guardado) fs.rmSync(x.f, { force: true }); };
    porDesfazer.add(() => { limpar(); for (const x of ficheiros) if (x.guardado) fs.renameSync(x.anterior, x.f); });
    try {
      for (const x of ficheiros) if (x.havia) { fs.renameSync(x.f, x.anterior); x.guardado = true; }
      await fn();
      for (const x of ficheiros) obsoletos.push(x.anterior); // só se apaga no fim: até lá, cancelar ainda o repõe
    } catch (e) {
      limpar();
      falhas.push({ formato, motivo: carregar.curto(e) });
    }
  };
  const comHtml = formatos.includes('html') || formatos.includes('pdf');
  if (comHtml) await tentar('html', () => gravar(ruta('html'), geradores.html.generar({ datos, paginas, idioma, proyecto, fecha, versiones: vers, config: configTexto, evidencias: ev })));
  // Se o do auditor falhar, o relatório automático e o PDF saem na mesma
  if (comHtml && geradores.auditor) await tentar('auditor', () => gravar(doAuditor, geradores.auditor.generar({ datos, paginas, idioma, proyecto, fecha, versiones: vers, evidencias: ev, saida, migracao })));
  // O PDF imprime-se no browser e o Excel calcula-se aqui: correm ao mesmo tempo
  const pdfFn = () => { if (falhas.some((f) => f.formato === 'html')) throw new Error('o PDF imprime-se a partir do HTML, que falhou'); return geradores.pdf.generar({ rutaHtml: ruta('html'), rutaPdf: ruta('pdf'), rutaAnexos: anexos, chrome: typeof chrome === 'function' ? chrome() : chrome, titulo: `${TEXTOS[idioma].titulo} · ${proyecto}`, navegador: browser }); };
  const xlsxFn = () => geradores.excel.generar({ datos, paginas, idioma, proyecto, fecha, versiones: vers, ruta: ruta('xlsx'), evidencias: ev });
  await Promise.all([formatos.includes('pdf') && tentar('pdf', pdfFn), formatos.includes('xlsx') && tentar('xlsx', xlsxFn)]);
  porDesfazer.clear(); for (const f of obsoletos) fs.rmSync(f, { force: true });
  return falhas.sort((a, b) => FORMATOS.indexOf(a.formato) - FORMATOS.indexOf(b.formato));
}

// Comunica o que falhou. O código de saída só é 0 com os dados gravados e o HTML gerado, se foi pedido, e pelo menos um dos formatos pedidos
function comunicarFalhas(falhas, formatos) {
  for (const f of falhas) console.error(`ATENÇÃO: não foi possível gerar ${f.formato === 'evidencias' ? 'as capturas de ecrã' : f.formato === 'auditor' ? 'o relatório do auditor' : `o ficheiro ${f.formato.toUpperCase()}`}${f.idioma ? ` na outra língua (${f.idioma})` : ''} (${f.motivo}).`);
  const falhou = (x) => falhas.some((f) => f.formato === x && !f.idioma); // a outra língua não muda o resultado do que foi pedido
  if (falhou('html') || formatos.every(falhou)) process.exitCode = 1;
}

function comunicarIncompleta(datos, paginas) {
  if (!datos.resumen.incompleta) return;
  console.log('ATENÇÃO: auditoria incompleta. A ausência de erros nestas páginas não é um resultado limpo.');
  const np = datos.resumen.incompleta.paginas; if (np.length) console.log(`  Páginas não analisadas: ${np.map((i) => paginas[i].nombre).join(', ')}`);
  for (const a of datos.avisosPagina) console.log(`  ${paginas[a.pagina].nombre}: ${[a.qualweb && `sem QualWeb (${a.qualweb})`, a.navegador && `sem axe/Playwright (${a.navegador})`, ...a.avisos, ...(a.limites || []).map((x) => `limite: ${x}`)].filter(Boolean).join('; ')}`);
}

// Corre os dois motores. Se só um falhar, conserva os resultados do outro e regista o que faltou; se falharem ambos, a página não foi analisada
// O QualWeb corre ao mesmo tempo que o navegador, que recebe a promessa e só espera por ela quando precisa dos resultados
const semSegredos = (p, x) => (p.login ? login.ocultarSegredos(x, p.login) : x);
async function analisarPagina(p, qw, nav) {
  const pq = (async () => {
    let rq; try { rq = await qw.evaluar(p); } catch (e) { rq = qwVazio(carregar.curto(e)); }
    if (!rq.falha && !rq.ejecucion.length) rq.falha = qwVazio().falha;
    if (rq.falha) p.semQualweb = rq.falha = semSegredos(p, carregar.curto(rq.falha));
    return rq;
  })();
  let rn, erro = null;
  try { rn = await nav.analizar(p, pq); } catch (e) { erro = e; }
  const rq = await pq;
  if (erro) { if (rq.falha) throw erro; rn = navVazio(semSegredos(p, carregar.curto(erro))); }
  return { rq, rn };
}

// Analisa as páginas, no máximo «n» ao mesmo tempo, e devolve os brutos pela ordem das páginas. Os lugares de rede e de browser
// são geridos pelos motores (limite partilhado); aqui só se evita ter todas as páginas abertas a meio.
async function analisarPaginas({ paginas, total = paginas.length, qw, nav, n = 1, saida, escrever = console.log, avisar = progreso, aoConcluir = () => {} }) {
  const porPagina = [], emCurso = new Set(), correr = limitador(n); let feitas = 0, falhadas = 0;
  const evento = (fase, p, extra) => avisar({ fase, i: p.indice + 1, n: paginas.length, nombre: p.nombre, feitas, falhadas, emCurso: [...emCurso].map((x) => x.nombre), ...extra });
  await Promise.all(paginas.map((p) => correr(async () => {
    const t = Date.now(), cab = `  [${p.indice + 1}/${total}] ${p.nombre} … `;
    emCurso.add(p); evento('pagina', p);
    // Uma página inacessível ou bloqueada fica registada e a auditoria continua com as restantes
    try {
      const v = await nav.verificar(p);
      if (v.urlFinal && p.url && new URL(v.urlFinal).host !== new URL(p.url).host) p.redirecionada = paginas.some((x) => x.login) ? carregar.semParametros(v.urlFinal) : v.urlFinal;
      // Com sessão, uma página sem permissão costuma levar a outra do mesmo site: o relatório tem de o dizer
      else if (p.login) { const d = carregar.desvio(p.url, v.urlFinal); if (d) p.redirecionada = d; }
      if (p.login && p.redirecionada) p.redirecionada = login.ocultarSegredos(p.redirecionada, p.login);
      const { rq, rn } = await analisarPagina(p, qw, nav);
      p.escala = (rn.capturas || []).map((c) => { const f = `evidencias/p${String(p.indice + 1).padStart(2, '0')}-${ESCALAS[c.id]}.jpg`; fs.mkdirSync(path.join(saida, 'evidencias'), { recursive: true }); fs.writeFileSync(path.join(saida, f), c.buffer); return { id: c.id, archivo: f }; });
      delete rn.capturas;
      if (p.duvidaLogin) (rn.limites = rn.limites || []).push('sessão: a página mostra um pedido de palavra-passe; confirme na captura que é a área privada e não o login');
      for (const c of cookies.limites(p)) { (rn.limites = rn.limites || []).push(c); escrever(`  ${p.nombre}: ${c}`); }
      if (p.cookies && p.cookies.semAxe) (rn.avisos = rn.avisos || []).push(`axe: o aviso de cookies não foi analisado (${p.cookies.semAxe})`);
      if (p.login) { login.ocultarSegredos(rq, p.login); login.ocultarSegredos(rn, p.login); }
      porPagina.push({ indice: p.indice, qw: rq, nav: rn });
      feitas++; emCurso.delete(p);
      escrever(`${cab}QualWeb ${rq.resultados.length}, axe/Playwright ${rn.resultados.length} resultados (${((Date.now() - t) / 1000).toFixed(1)} s)${rq.falha ? ` · SEM QUALWEB: ${p.semQualweb}` : ''}${rn.falha ? ` · SEM AXE/PLAYWRIGHT: ${rn.falha}` : ''}${rn.avisos.length ? ' · avisos: ' + rn.avisos.join('; ') : ''}`);
      evento('pagina-concluida', p);
    } catch (e) {
      p.falha = semSegredos(p, { codigo: e.codigo || 'analise', detalhe: e.codigo ? e.detalhe : carregar.curto(e) });
      feitas++; falhadas++; emCurso.delete(p);
      escrever(`${cab}NÃO ANALISADA. ${carregar.motivo(p.falha, 'pt')}`);
      evento('pagina-falhada', p, { motivo: carregar.motivo(p.falha, 'pt') });
    }
    porPagina.sort((a, b) => a.indice - b.indice);
    aoConcluir(porPagina);
  })));
  return porPagina;
}

// ---------- análise por lotes
// As páginas alternam entre lotes: as mais pesadas costumam vir seguidas
const doLote = (paginas, { k, n }) => paginas.filter((p, i) => i % n === k - 1);
// O que se grava de cada página: nem o HTML, nem a sessão, nem os dados temporários de carga
const limparPaginas = (paginas) => paginas.map(({ html: _h, almacenamiento: _a, login: _l, consentimento: _s, axeAviso: _x, avisoAberto: _b, duvidaLogin: _d, carga: _c, ...r }) => r);

// Grava-se depois de cada página: se o lote for interrompido, as que já terminaram não se perdem
function gravarLote(saida, dados, nome = 'lote.json') {
  gravar(path.join(saida, nome), JSON.stringify({ v: 1, ...dados, paginas: limparPaginas(dados.paginas) }));
}
// Uma auditoria sem lotes grava o mesmo, como lote único, até ter os relatórios. Os segredos das páginas com login já saíram de tudo o que aqui chega
const PARCIAL = 'parcial.json';

// Lê os lotes de uma pasta. As páginas sem resultado nem motivo (lote falhado ou interrompido) ficam como não analisadas
function lerLotes(dir, parcial = false) {
  const raiz = path.resolve(dir), nome = parcial ? PARCIAL : 'lote.json', pastas = parcial ? [raiz] : fs.existsSync(raiz) ? [raiz, ...fs.readdirSync(raiz, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(raiz, e.name)).sort()] : [];
  const lotes = [];
  for (const d of pastas) {
    const f = path.join(d, nome); if (!fs.existsSync(f)) continue;
    try { const l = JSON.parse(fs.readFileSync(f, 'utf8')); if (l.v !== 1) throw new Error('versão desconhecida'); lotes.push({ ...l, dir: d }); } catch (e) { console.error(`ATENÇÃO: lote ignorado (${path.relative(raiz, f)}: ${carregar.curto(e)}).`); }
  }
  if (!lotes.length && parcial) throw new Error(`Não há nada para recuperar nesta pasta: falta o ficheiro ${PARCIAL} ou não se consegue ler.`);
  if (!lotes.length) throw new Error('Nenhum lote da análise terminou: não há resultados para juntar.');
  const chave = (l) => JSON.stringify([l.lote.n, l.paginas.map((p) => p.url)]);
  if (lotes.some((l) => chave(l) !== chave(lotes[0])) || new Set(lotes.map((l) => l.lote.k)).size !== lotes.length) throw new Error('Os lotes não são da mesma auditoria.');
  const paginas = lotes[0].paginas.map((p) => ({ ...p })), porPagina = [];
  for (const l of lotes) {
    for (const p of doLote(l.paginas, l.lote)) paginas[p.indice] = p;
    porPagina.push(...l.porPagina);
  }
  porPagina.sort((a, b) => a.indice - b.indice);
  const com = new Set(porPagina.map((x) => x.indice));
  for (const p of paginas) if (!p.falha && !com.has(p.indice)) p.falha = parcial ? { codigo: 'interrompida' } : { codigo: 'analise', detalhe: 'o lote não terminou / el lote no terminó' };
  return { paginas, porPagina, lotes };
}

function lerConfig() {
  const sensibles = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/reglas-sensibles.json'), 'utf8'));
  const descartes = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/descartes.json'), 'utf8'));
  const texto = `reglas-sensibles.json (${sensibles.categorias.map((c) => c.id).join(', ')}) · descartes.json (${descartes.descartes.map((d) => d.regla.replace(/^\w+:/, '')).join(', ')})`;
  return { sensibles, descartes, texto };
}

// O que a página dos testes manuais (site/validar.html) precisa de saber desta auditoria
function gravarValidacao(saida, r) { gravar(path.join(saida, 'validacao.json'), JSON.stringify(dadosValidacao(r))); }

// Data e hora desta máquina, com o fuso: «2027-01-02 09:30 (UTC+01:00)». O início é igual ao das auditorias antigas, que não o diziam e eram em UTC
function dataLocal(d = new Date()) {
  const dois = (n) => String(n).padStart(2, '0'), f = -d.getTimezoneOffset(), a = Math.abs(f);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}:${dois(d.getMinutes())} (UTC${f < 0 ? '-' : '+'}${dois(Math.floor(a / 60))}:${dois(a % 60)})`;
}
// Línguas e formatos que já têm relatório numa pasta: { pt: ['html', 'pdf'] }
function existentes(dir) {
  const out = {};
  for (const f of fs.readdirSync(dir)) { const m = /^informe-(es|pt)\.(html|pdf|xlsx)$/.exec(f); if (m) (out[m[1]] = out[m[1]] || []).push(m[2]); }
  return out;
}

// Volta a consolidar os resultados brutos com a configuração atual (regras sensíveis, descartes) e gera os relatórios
async function regenerar(o) {
  const dir = path.dirname(path.resolve(o.regenerar));
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'resultados.json'), 'utf8'));
  const brutos = JSON.parse(fs.readFileSync(path.join(dir, 'brutos.json'), 'utf8'));
  const idioma = o.idioma || r.idioma;
  const saida = path.resolve(o.saida || dir);
  fs.mkdirSync(saida, { recursive: true, mode: 0o700 });
  const cfg = lerConfig();
  const datos = consolidar({ paginas: r.paginas, porPagina: brutos.porPagina, sensibles: cfg.sensibles, descartes: cfg.descartes, base: brutos.base, nvda: brutos.nvda, voiceover: brutos.voiceover });
  // Os números mudam para todas as línguas: as que já têm relatório na pasta voltam a sair, nos formatos que tinham, para nenhum ficar com os antigos
  const havia = existentes(saida), regeneracion = { fecha: dataLocal(), herramienta: versiones.herramienta };
  const limpo = { ...r, idioma, configuracion: cfg.texto, ...datos, regeneracion };
  const migracao = migrarIds(r, datos.patrones); if (migracao) limpo.migracao = migracao;
  gravar(path.join(saida, 'resultados.json'), JSON.stringify(limpo, null, 1));
  gravarValidacao(saida, limpo);
  if (saida !== dir) {
    fs.copyFileSync(path.join(dir, 'brutos.json'), path.join(saida, 'brutos.json'));
    if (fs.existsSync(path.join(dir, 'evidencias'))) fs.cpSync(path.join(dir, 'evidencias'), path.join(saida, 'evidencias'), { recursive: true });
  }
  // O browser só é preciso para o PDF: sem ele, o HTML e o Excel saem na mesma
  const falhas = [];
  for (const l of [idioma, ...Object.keys(havia).filter((x) => x !== idioma)]) {
    const formatos = FORMATOS.filter((f) => (l === idioma && o.formatos.includes(f)) || (havia[l] || []).includes(f));
    const mal = await gerarRelatorios({ datos, paginas: r.paginas, idioma: l, proyecto: r.proyecto, fecha: r.fecha, vers: { ...r.versiones, regeneracion }, saida, formatos, chrome: () => chromeDisponivel(o.chrome), configTexto: cfg.texto, migracao });
    falhas.push(...mal.map((f) => (l === idioma ? f : { ...f, idioma: l })));
  }
  const s = datos.resumen;
  console.log(`Relatórios gerados em ${saida} (${[idioma, ...Object.keys(havia).filter((x) => x !== idioma)].join(', ')}) com a configuração atual: ${s.entradas.confirmado} problemas confirmados pela ferramenta, ${s.entradas.validar} situações por confirmar, ${s.entradas.alarmes} prováveis falsos alarmes, ${s.patrones.descartado} descartados (problemas distintos).`);
  comunicarIncompleta(datos, r.paginas); comunicarFalhas(falhas, o.formatos);
  progreso({ fase: 'fin', resumen: s, saida, idioma, falhas });
}

// Consolida uma só vez, tira as capturas e gera os relatórios. Serve a execução única e a junção de lotes
async function concluir({ o, t0, id, fecha, saida, paginas, porPagina, base, proyecto, chrome, browser, limite, vers = versiones, leituras = null, semCapturas = [] }) {
  if (!porPagina.length) throw new Error(`Nenhuma página pôde ser analisada. ${[...new Set(paginas.map((p) => carregar.motivo(p.falha, 'pt')))].join(' ')}`);
  progreso({ fase: 'consolidar' });
  const cfg = lerConfig();
  const leituraNvda = o.nvda ? nvda.leer(o.nvda) : (leituras || {}).nvda || null, leituraVo = o.voiceover ? nvda.leer(o.voiceover, nvda.indicioVO) : (leituras || {}).voiceover || null;
  const datos = consolidar({ paginas, porPagina, sensibles: cfg.sensibles, descartes: cfg.descartes, base, nvda: leituraNvda, voiceover: leituraVo });
  const configTexto = cfg.texto;
  // Antes de brutos.json, e também com --sem-evidencias: quando ele existe com este identificador, o índice das capturas também é desta auditoria
  if (!leituras) evidencias.esvaziar(saida);
  gravar(path.join(saida, 'brutos.json'), JSON.stringify({ id, fecha, base, porPagina, nvda: leituraNvda, voiceover: leituraVo }));
  const limpo = { proyecto, fecha, idioma: o.idioma, versiones: vers, configuracion: configTexto, paginas: limparPaginas(paginas), ...datos };
  gravar(path.join(saida, 'resultados.json'), JSON.stringify(limpo, null, 1));
  gravarValidacao(saida, limpo);
  const falhas = [];
  if (!o.semEvidencias) {
    // Capturas dos problemas já consolidados; não altera resultados nem decisões
    console.log('A guardar as capturas de ecrã dos problemas…');
    try {
      const ev = await evidencias.capturar({ datos, paginas, chrome, saida, progreso, navegador: vivo(browser), limite, semCapturas, conservar: !!leituras });
      console.log(`Evidências: ${ev.guardadas} de ${ev.total} capturas guardadas em ${path.join(saida, 'evidencias')}`);
    } catch (e) { falhas.push({ formato: 'evidencias', motivo: carregar.curto(e) }); }
  }
  falhas.push(...await gerarRelatorios({ datos, paginas, idioma: o.idioma, proyecto, fecha, vers, saida, formatos: o.formatos, chrome, configTexto, navegador: vivo(browser) }));

  const r = datos.resumen;
  console.log(`\nConcluído em ${((Date.now() - t0) / 1000).toFixed(0)} s. ${r.resultadosBrutos} resultados brutos → ${r.entradas.confirmado} problemas confirmados pela ferramenta, ${r.entradas.validar} situações por confirmar, ${r.entradas.alarmes} prováveis falsos alarmes, ${r.patrones.descartado} descartados (problemas distintos; ${r.problemas.confirmado + r.problemas.validar + r.problemas.descartado} por página); ${r.buenasPracticas} de boas práticas.`);
  console.log(`Critérios: ${Object.entries(r.criterios).map(([k, v]) => `${TEXTOS.pt.estadosCriterio[k]} ${v}`).join(' · ')}`);
  comunicarIncompleta(datos, paginas); comunicarFalhas(falhas, o.formatos);
  // Só agora se pode dispensar o que se guardou pelo caminho. Sem relatório, fica para outra tentativa
  if (!process.exitCode) { guardado = null; for (const f of [PARCIAL, `${PARCIAL}.tmp`]) fs.rmSync(path.join(saida, f), { force: true }); }
  console.log(`Resultados em ${saida}`);
  progreso({ fase: 'fin', resumen: r, saida, idioma: o.idioma, falhas });
}
// Browser reutilizável, ou undefined se tiver caído: nesse caso as capturas e o PDF abrem outro
const vivo = (b) => (b && b.isConnected() ? b : undefined);

function prepararSaida(o) {
  const fecha = dataLocal();
  const saida = path.resolve(o.saida || `relatorio-${fecha.slice(0, 16).replace(/[: ]/g, '-')}`);
  fs.mkdirSync(saida, { recursive: true, mode: 0o700 }); // só para as pastas novas: pode ter dados de clientes
  return { saida, fecha, id: randomUUID() };
}

async function juntar(o) {
  const t0 = Date.now(), { paginas, porPagina, lotes } = lerLotes(o.juntar), chrome = chromeDisponivel(o.chrome), { saida, fecha, id } = prepararSaida(o);
  o.idioma = o.idioma || lotes[0].idioma;
  console.log(`A juntar ${lotes.length} de ${lotes[0].lote.n} lote(s): ${porPagina.length} de ${paginas.length} página(s) com resultados.`);
  for (const l of lotes) for (const p of doLote(l.paginas, l.lote)) for (const e of p.escala || []) { const de = path.join(l.dir, 'evidencias', path.basename(e.archivo)); if (fs.existsSync(de)) { fs.mkdirSync(path.join(saida, 'evidencias'), { recursive: true }); fs.copyFileSync(de, path.join(saida, 'evidencias', path.basename(e.archivo))); } }
  // Um só browser para as capturas e o PDF. Se não abrir, cada passo tenta o seu e comunica a falha
  const browser = porPagina.length ? await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) }).catch(() => null) : null;
  try { await concluir({ o, t0, id, fecha, saida, paginas, porPagina, base: null, proyecto: o.projeto || lotes[0].proyecto, chrome, browser, limite: limitador(capacidad(o.paralelo)) }); } finally { if (browser) await browser.close(); }
}

// Relatórios de uma auditoria que parou a meio, na própria pasta. Não volta a analisar: as páginas em falta ficam como não analisadas
async function recuperar(o) {
  const t0 = Date.now(), saida = path.resolve(o.recuperar), { paginas, porPagina, lotes: [l] } = lerLotes(saida, true), chrome = chromeDisponivel(o.chrome);
  if (!porPagina.length) throw new Error('Nenhuma página chegou a ser analisada: não há nada para recuperar.');
  guardado = { saida, feitas: porPagina.length, total: paginas.length };
  o.idioma = o.idioma || l.idioma;
  console.log(`A recuperar ${porPagina.length} de ${paginas.length} página(s) já analisadas.`);
  if (l.emFalta) juntarEmFalta(l.emFalta, paginas, porPagina);
  // Se parou já depois de consolidar, as leituras de ecrã e as capturas desta auditoria estão feitas: não se perdem nem se repetem
  const ler = (n) => { try { return JSON.parse(fs.readFileSync(path.join(saida, n), 'utf8')); } catch (e) { return null; } };
  const b = ler('brutos.json'), leituras = b && (l.id && b.id ? b.id === l.id : b.fecha === l.fecha) ? b : null; // a data só vai ao minuto; as auditorias antigas não têm identificador
  if (l.semEvidencias) o.semEvidencias = true;
  if (l.comVoiceover && !leituras && !o.voiceover) o.voiceover = { erro: 'A auditoria parou antes de terminar a leitura com o VoiceOver.', paginas: [] };
  // As leituras pedidas com --nvda e --voiceover estão em ficheiros da pessoa: usam-se se ainda lá estiverem; se não, o relatório di-lo
  if (!leituras) for (const k of ['nvda', 'voiceover']) {
    const f = (l.leitores || {})[k]; if (!f || o[k]) continue;
    try { nvda.leer(f); o[k] = f; } catch (e) { o[k] = { erro: `O ficheiro da leitura já não se consegue ler (${path.basename(f)}).`, paginas: [] }; console.error(`ATENÇÃO: não foi possível ler ${f}. O relatório sai sem essa leitura e di-lo.`); }
  }
  const browser = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) }).catch(() => null);
  try { await concluir({ o, t0, id: l.id, fecha: l.fecha, saida, paginas, porPagina, base: l.base || null, proyecto: o.projeto || l.proyecto, chrome, browser, limite: limitador(capacidad(o.paralelo)), vers: l.versiones, leituras, semCapturas: l.semCapturas || [] }); } finally { if (browser) await browser.close(); }
}

// Uma página sem o CSS ou as imagens dela não se vê como na realidade: o relatório di-lo
function juntarEmFalta(emFalta, paginas, porPagina) {
  for (const pp of porPagina) {
    const p = paginas[pp.indice]; if (!p.url) continue;
    const l = emFalta.filter((x) => x.pagina === new URL(p.url).pathname).map((x) => { try { return decodeURIComponent(x.caminho).slice(1); } catch (e) { return x.caminho.slice(1); } });
    if (l.length) (pp.nav.limites = pp.nav.limites || []).push(`recursos: a página pede ${l.length} ficheiro(s) que não foram carregados (${l.slice(0, 5).join(', ')}${l.length > 5 ? '…' : ''}); o aspeto e o contraste podem ser diferentes dos reais`);
  }
}

async function principal() {
  const o = args(process.argv.slice(2));
  if (o.regenerar) return regenerar(o);
  if (o.juntar) return juntar(o);
  if (o.recuperar) return recuperar(o);
  if (o.ajuda || (!o.url.length && !o.html && !o.htmlTexto && !o.pasta)) { console.log(AJUDA); process.exit(o.ajuda ? 0 : 1); }
  o.idioma = o.idioma || 'es';
  const chrome = chromeDisponivel(o.chrome);
  const t0 = Date.now(), { saida, fecha, id } = prepararSaida(o);

  // ---- Páginas
  let srv = null, paginas = [], sessao = null, proyecto = o.projeto || '';
  if (o.pasta || o.html) {
    const raiz = path.resolve(o.pasta || path.dirname(o.html));
    srv = await servidor.iniciar(raiz);
    let lista;
    if (o.paginas) { const def = JSON.parse(fs.readFileSync(o.paginas, 'utf8')); lista = def.paginas.map((p) => ({ ...p, ruta: p.caminho || p.ruta })); sessao = def.sessao || null; proyecto = proyecto || def.projeto || ''; }
    else lista = (o.html ? [path.basename(o.html)] : listarHtml(raiz)).map((r) => ({ nombre: r, mostrar: r, ruta: r.split('/').map(encodeURIComponent).join('/') })); // um nome com «#», «?» ou «%» continua a ser um ficheiro
    paginas = lista.map((p) => ({ nombre: p.nome || p.nombre || p.ruta, url: new URL(p.ruta, srv.url).href, mostrar: p.mostrar || p.ruta, sesion: !!p.sessao || !!p.sesion, espera: p.espera }));
    proyecto = proyecto || path.basename(raiz);
  }
  for (const u of o.url) paginas.push({ nombre: u, url: u, mostrar: u });
  if (o.htmlTexto) paginas.push({ nombre: path.basename(o.htmlTexto), html: fs.readFileSync(o.htmlTexto, 'utf8'), mostrar: o.htmlTexto + ' (HTML)' });
  paginas.forEach((p, i) => { p.indice = i; });
  proyecto = proyecto || 'Auditoria';

  if (sessao && paginas.some((p) => p.sesion)) {
    progreso({ fase: 'sesion' });
    process.stdout.write('A iniciar a sessão de teste… ');
    const ls = await capturarSessao(srv.url, sessao, chrome);
    for (const p of paginas) if (p.sesion) p.almacenamiento = ls;
    console.log(`ok (${Object.keys(ls).length} chaves de localStorage)`);
  }

  // A página de login indicada avalia-se como a vê quem ainda não entrou: com sessão, o site mostraria outra
  if (o.login) {
    const urlLogin = o.login === true ? null : o.login, privadas = paginas.filter((p) => o.url.includes(p.url) && !(urlLogin && carregar.mesmoEndereco(p.url, urlLogin)));
    if (!privadas.length) throw new Error('Indique pelo menos uma página da área privada, além da página de login. Se a área privada tem o mesmo endereço, não indique a página de login.');
    const c = login.confirmacoes();
    try {
      const s = await login.iniciarSessao({ chrome, url: urlLogin || privadas[0].url, urlLogin, pagina: privadas[0], esperar: c.esperar, avisar: (fase, aviso) => {
        progreso({ fase, aviso });
        console.log(fase === 'login' ? `${aviso ? `${aviso} ` : ''}Faça o login na janela do Chrome que se abriu. Quando estiver dentro, volte aqui e carregue em ${process.env.AUDITAR_PROGRESO === '1' ? '«Já entrei, continuar»' : 'Enter'}.` : 'A confirmar a sessão…');
      } });
      for (const p of privadas) p.login = s;
      console.log(`${s.duvida ? `ATENÇÃO: não foi possível confirmar a sessão. ${s.duvida} Continua-se com` : 'Sessão confirmada:'} ${privadas.length} página(s) com sessão${privadas.length < o.url.length ? ` e ${o.url.length - privadas.length} como visitante` : ''}. A sessão não fica gravada.`);
    } finally { c.fechar(); }
  }

  // ---- Motores. O limite é um só para toda a auditoria: cada motor pede-lhe os lugares de que precisa
  const viewport = { width: 1366, height: 768 }, n = capacidad(o.paralelo), limite = limitador(n);
  if (o.manterCookies) for (const p of paginas) p.manterCookies = true;
  const escolhidas = o.lote ? doLote(paginas, o.lote) : paginas;
  const lote = o.lote && ((porPagina) => gravarLote(saida, { lote: o.lote, idioma: o.idioma, proyecto, paginas, porPagina }));
  if (lote) lote([]);
  // As páginas com sessão, as do servidor desta execução e as de código colado não se podem voltar a abrir para as capturas
  const semCapturas = paginas.filter((p) => p.login || p.almacenamiento || !p.url || (srv && p.url.startsWith(srv.url))).map((p) => p.indice);
  const leitores = Object.fromEntries(['nvda', 'voiceover'].filter((k) => o[k]).map((k) => [k, path.resolve(o[k])]));
  let avisado = false;
  const parcial = (porPagina) => {
    try {
      gravarLote(saida, { lote: { k: 1, n: 1 }, id, idioma: o.idioma, proyecto, fecha, versiones, base: srv ? srv.url : null, emFalta: srv ? srv.emFalta : null, semEvidencias: !!o.semEvidencias, comVoiceover: !!o.comVoiceover, leitores, semCapturas, paginas, porPagina }, PARCIAL);
      guardado = { saida, feitas: porPagina.length, total: paginas.length };
    } catch (e) { if (!avisado) console.error(`ATENÇÃO: não foi possível guardar o que já foi analisado (${carregar.curto(e)}). Se a auditoria parar, perde-se.`); avisado = true; } // a análise continua
  };
  console.log(`A analisar ${escolhidas.length} página(s)${o.lote ? ` de ${paginas.length} (lote ${o.lote.k} de ${o.lote.n})` : ''} com ${versiones.qualweb}, ${versiones.axeTexto} e ${versiones.playwrightTexto}, com ${n} lugar(es) em paralelo.`);
  let qw = null, nav = null;
  try {
    qw = await qualweb.crear({ chrome, viewport, limite });
    nav = await navegador.crear({ chrome, viewport, leitor: !o.semLeitor, limite });
    const porPagina = await analisarPaginas({ paginas: escolhidas, total: paginas.length, qw, nav, n, saida, aoConcluir: lote || parcial });
    if (qw.errores.length) console.log('Erros do QualWeb:', qw.errores);
    const q = qw; qw = null; await q.cerrar();
    if (lote) { console.log(`Lote ${o.lote.k} de ${o.lote.n} concluído em ${((Date.now() - t0) / 1000).toFixed(0)} s: ${porPagina.length} de ${escolhidas.length} página(s) analisada(s). Resultados em ${saida}`); return; }
    if (srv) juntarEmFalta(srv.emFalta, paginas, porPagina);
    if (o.comVoiceover) {
      const e = voiceover.estado(), lidas = paginas.filter((p) => !p.falha && p.url), avisar = (i) => progreso({ fase: 'voiceover', i: i + 1, n: lidas.length });
      if (e.disponivel) console.log(`A ler ${lidas.length} página(s) com o VoiceOver. Não use o teclado nem o rato até terminar.`);
      o.voiceover = e.disponivel ? await voiceover.ler(lidas, { avisar, escrever: (l) => console.log(lidas.reduce((t, p) => (p.login ? login.ocultarSegredos(t, p.login) : t), l)) }) : { erro: e.motivo, paginas: [] };
      // O endereço de cada página volta a ser o pedido, para a leitura não perder a ligação à página
      for (const p of paginas) if (p.login) login.ocultarSegredos(o.voiceover, p.login);
      (o.voiceover.paginas || []).forEach((x, i) => { if (lidas[i]) x.url = lidas[i].mostrar || lidas[i].url; });
    }
    // O browser da análise fica aberto para as capturas e o PDF
    await concluir({ o, t0, id, fecha, saida, paginas, porPagina, base: srv ? srv.url : null, proyecto, chrome, browser: nav.navegador, limite });
  } finally { if (qw) await qw.cerrar(); if (nav) await nav.cerrar(); if (srv) await srv.cerrar(); }
}

if (require.main === module) { tratarSinais(); principal().catch((e) => { console.error('\nErro:', e.message); if (guardado && guardado.feitas) console.error(comoRecuperar()); process.exit(1); }); }
module.exports = { args, analisarPagina, analisarPaginas, doLote, gravarLote, lerLotes, gerarRelatorios, gravarValidacao, juntarEmFalta, regenerar, recuperar, dataLocal };
