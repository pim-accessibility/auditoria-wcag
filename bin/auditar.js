#!/usr/bin/env node
'use strict';
// auditar: auditoria WCAG 2.2 A/AA assistida. Interface em português; relatório em espanhol por omissão.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const servidor = require('../src/servidor');
const qualweb = require('../src/motores/qualweb');
const navegador = require('../src/motores/navegador');
const { consolidar } = require('../src/consolidar');
const html = require('../src/informe/html');
const excel = require('../src/informe/excel');
const pdf = require('../src/informe/pdf');
const versiones = require('../src/versiones');
const TEXTOS = require('../src/informe/textos');
const evidencias = require('../src/evidencias');
const carregar = require('../src/carregar');
const nvda = require('../src/motores/nvda');

// Eventos de progresso legíveis pela interface local (só quando AUDITAR_PROGRESO=1)
const progreso = (ev) => { if (process.env.AUDITAR_PROGRESO === '1') console.log('@@PROGRESO ' + JSON.stringify(ev)); };

const AJUDA = `
Uso: auditar [opções]

Entrada (escolher uma):
  --url <url>              Página a avaliar (pode repetir-se)
  --html <ficheiro.html>   Ficheiro HTML; a pasta é servida localmente para carregar CSS, JS e imagens
  --html-texto <ficheiro>  Avalia o código HTML tal como está, sem recursos externos (contraste pouco fiável)
  --pasta <pasta>          Pasta de um protótipo; com --paginas indica as vistas, sem --paginas usa todos os .html

Opções:
  --paginas <ficheiro.json> Lista de páginas e sessão (ver exemplos/vistas.json)
  --idioma es|pt           Língua do relatório (por omissão: es)
  --saida <pasta>          Pasta dos resultados (por omissão: ./relatorio-AAAA-MM-DD-HHMM)
  --formatos html,pdf,xlsx Formatos a gerar (por omissão: os três)
  --projeto <nome>         Nome do projeto no relatório
  --sem-evidencias         Não guarda as capturas de ecrã dos problemas
  --sem-leitor             Não corre o leitor de ecrã virtual
  --nvda <ficheiro.json>   Junta ao relatório a leitura feita pelo NVDA (scripts/nvda/ler.js, em Windows)
  --chrome <caminho>       Chrome/Chromium a usar (ou variável CHROME_PATH)
  --regenerar <resultados.json>  Volta a consolidar e gerar os relatórios sem repetir a análise
                           (noutra língua, ou depois de mudar as regras sensíveis ou os descartes)
  --ajuda                  Mostra esta ajuda

A ferramenta nunca declara um critério como conforme: a validação final é do auditor.
`;

const ESCALAS = { base: 9001, 'zoom-200': 9002, 'texto-200': 9003, espaciado: 9004 };

function args(argv) {
  const o = { url: [], formatos: ['html', 'pdf', 'xlsx'], idioma: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    switch (a) {
      case '--url': o.url.push(v); i++; break;
      case '--html': o.html = v; i++; break;
      case '--html-texto': o.htmlTexto = v; i++; break;
      case '--pasta': o.pasta = v; i++; break;
      case '--paginas': o.paginas = v; i++; break;
      case '--idioma': o.idioma = v; i++; break;
      case '--saida': o.saida = v; i++; break;
      case '--formatos': o.formatos = v.split(',').map((s) => s.trim()); i++; break;
      case '--projeto': o.projeto = v; i++; break;
      case '--chrome': o.chrome = v; i++; break;
      case '--regenerar': o.regenerar = v; i++; break;
      case '--sem-evidencias': o.semEvidencias = true; break;
      case '--nvda': o.nvda = v; i++; break;
      case '--sem-leitor': o.semLeitor = true; break;
      case '--ajuda': case '-h': case '--help': o.ajuda = true; break;
      default: throw new Error(`Opção desconhecida: ${a}`);
    }
  }
  return o;
}

function chromeDisponivel(pedido) {
  if (pedido) return pedido;
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try { if (fs.existsSync(chromium.executablePath())) return undefined; } catch (e) { /* sem browser do Playwright */ }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe']) if (fs.existsSync(p)) return p;
  throw new Error('Não encontrei nenhum Chrome. Instale com «npx playwright install chromium» ou indique --chrome <caminho>.');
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

// Relatórios com o nome da língua (informe-es.html, informe-pt.pdf…) para os dois poderem coexistir na mesma pasta
async function gerarRelatorios({ datos, paginas, idioma, proyecto, fecha, vers, saida, formatos, chrome, configTexto }) {
  const ev = evidencias.leer(saida);
  const rutaHtml = path.join(saida, `informe-${idioma}.html`);
  progreso({ fase: 'informes', idioma });
  if (formatos.includes('html') || formatos.includes('pdf')) fs.writeFileSync(rutaHtml, html.generar({ datos, paginas, idioma, proyecto, fecha, versiones: vers, config: configTexto, evidencias: ev }));
  if (formatos.includes('pdf')) await pdf.generar({ rutaHtml, rutaPdf: path.join(saida, `informe-${idioma}.pdf`), chrome, titulo: `${TEXTOS[idioma].titulo} · ${proyecto}` });
  if (formatos.includes('xlsx')) await excel.generar({ datos, paginas, idioma, proyecto, fecha, versiones: vers, ruta: path.join(saida, `informe-${idioma}.xlsx`), evidencias: ev });
}

function lerConfig() {
  const sensibles = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/reglas-sensibles.json'), 'utf8'));
  const descartes = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/descartes.json'), 'utf8'));
  const texto = `reglas-sensibles.json (${sensibles.categorias.map((c) => c.id).join(', ')}) · descartes.json (${descartes.descartes.map((d) => d.regla.replace(/^\w+:/, '')).join(', ')})`;
  return { sensibles, descartes, texto };
}

// Volta a consolidar os resultados brutos com a configuração atual (regras sensíveis, descartes) e gera os relatórios
// O que a página dos testes manuais (site/validar.html) precisa de saber desta auditoria
function gravarValidacao(saida, r) {
  const nome = (g, i) => { const x = g.reglas[0]; return `${html.nombreRegla(x, i) || x.regla}`; };
  fs.writeFileSync(path.join(saida, 'validacao.json'), JSON.stringify({
    proyecto: r.proyecto, idioma: r.idioma, fecha: r.fecha,
    paginas: r.paginas.map((p) => ({ nombre: p.nombre, url: p.url || null, falha: !!p.falha })),
    criterios: r.criterios.map((c) => ({ id: c.id, nivel: c.nivel, nombre: c.nombre, estado: c.estado })),
    patrones: r.patrones.filter((g) => g.estado !== 'descartado').map((g) => ({ id: g.id, estado: g.estado, criterios: g.criterios, nombre: { es: nome(g, 'es'), pt: nome(g, 'pt') }, veces: g.ocurrencias.length }))
  }));
}

async function regenerar(o) {
  const dir = path.dirname(path.resolve(o.regenerar));
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'resultados.json'), 'utf8'));
  const brutos = JSON.parse(fs.readFileSync(path.join(dir, 'brutos.json'), 'utf8'));
  const idioma = o.idioma || r.idioma;
  const saida = path.resolve(o.saida || dir);
  fs.mkdirSync(saida, { recursive: true });
  const cfg = lerConfig();
  const datos = consolidar({ paginas: r.paginas, porPagina: brutos.porPagina, sensibles: cfg.sensibles, descartes: cfg.descartes, base: brutos.base, nvda: brutos.nvda });
  const limpo = { ...r, idioma, configuracion: cfg.texto, ...datos };
  fs.writeFileSync(path.join(saida, 'resultados.json'), JSON.stringify(limpo, null, 1));
  gravarValidacao(saida, limpo);
  if (saida !== dir) {
    fs.copyFileSync(path.join(dir, 'brutos.json'), path.join(saida, 'brutos.json'));
    if (fs.existsSync(path.join(dir, 'evidencias'))) fs.cpSync(path.join(dir, 'evidencias'), path.join(saida, 'evidencias'), { recursive: true });
  }
  await gerarRelatorios({ datos, paginas: r.paginas, idioma, proyecto: r.proyecto, fecha: r.fecha, vers: r.versiones, saida, formatos: o.formatos, chrome: chromeDisponivel(o.chrome), configTexto: cfg.texto });
  const s = datos.resumen;
  console.log(`Relatórios gerados em ${saida} (${idioma}) com a configuração atual: ${s.patrones.confirmado} erros confirmados, ${s.patrones.validar} a validar, ${s.patrones.descartado} descartados (problemas distintos).`);
  progreso({ fase: 'fin', resumen: s, saida, idioma });
}

(async () => {
  const o = args(process.argv.slice(2));
  if (o.regenerar) return regenerar(o);
  if (o.ajuda || (!o.url.length && !o.html && !o.htmlTexto && !o.pasta)) { console.log(AJUDA); process.exit(o.ajuda ? 0 : 1); }
  o.idioma = o.idioma || 'es';
  if (!TEXTOS[o.idioma]) throw new Error('Idioma não suportado: use es ou pt.');
  const chrome = chromeDisponivel(o.chrome);
  const t0 = Date.now();
  const agora = new Date();
  const fecha = agora.toISOString().slice(0, 16).replace('T', ' ');
  const saida = path.resolve(o.saida || `relatorio-${agora.toISOString().slice(0, 16).replace(/[:T]/g, '-')}`);
  fs.mkdirSync(saida, { recursive: true });

  // ---- Páginas
  let srv = null, paginas = [], sessao = null, proyecto = o.projeto || '';
  if (o.pasta || o.html) {
    const raiz = path.resolve(o.pasta || path.dirname(o.html));
    srv = await servidor.iniciar(raiz);
    let lista;
    if (o.paginas) { const def = JSON.parse(fs.readFileSync(o.paginas, 'utf8')); lista = def.paginas.map((p) => ({ ...p, ruta: p.caminho || p.ruta })); sessao = def.sessao || null; proyecto = proyecto || def.projeto || ''; }
    else if (o.html) lista = [{ ruta: path.basename(o.html) }];
    else lista = listarHtml(raiz).map((r) => ({ ruta: r }));
    paginas = lista.map((p) => ({ nombre: p.nome || p.nombre || p.ruta, url: new URL(p.ruta, srv.url).href, mostrar: p.ruta, sesion: !!p.sessao || !!p.sesion, espera: p.espera }));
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

  // ---- Motores
  const viewport = { width: 1366, height: 768 };
  console.log(`A analisar ${paginas.length} página(s) com ${versiones.qualweb}, ${versiones.axeTexto} e ${versiones.playwrightTexto}.`);
  const qw = await qualweb.crear({ chrome, viewport });
  const nav = await navegador.crear({ chrome, viewport, leitor: !o.semLeitor });
  const porPagina = [];
  try {
    for (const p of paginas) {
      const t = Date.now();
      progreso({ fase: 'pagina', i: p.indice + 1, n: paginas.length, nombre: p.nombre });
      process.stdout.write(`  [${p.indice + 1}/${paginas.length}] ${p.nombre} … `);
      // Uma página inacessível ou bloqueada fica registada e a auditoria continua com as restantes
      let rq, rn;
      try {
        const v = await nav.verificar(p);
        if (v.urlFinal && p.url && new URL(v.urlFinal).host !== new URL(p.url).host) p.redirecionada = v.urlFinal;
        const antes = qw.errores.length;
        rq = await qw.evaluar(p);
        if (qw.errores.length > antes) p.semQualweb = carregar.curto(qw.errores[qw.errores.length - 1].error);
        rn = await nav.analizar(p, rq);
      } catch (e) {
        p.falha = { codigo: e.codigo || 'analise', detalhe: e.codigo ? e.detalhe : carregar.curto(e) };
        console.log(`NÃO ANALISADA. ${carregar.motivo(p.falha, 'pt')}`);
        progreso({ fase: 'pagina-falhada', i: p.indice + 1, n: paginas.length, nombre: p.nombre, motivo: carregar.motivo(p.falha, 'pt') });
        continue;
      }
      p.escala = (rn.capturas || []).map((c) => { const f = `evidencias/p${String(p.indice + 1).padStart(2, '0')}-${ESCALAS[c.id]}.jpg`; fs.mkdirSync(path.join(saida, 'evidencias'), { recursive: true }); fs.writeFileSync(path.join(saida, f), c.buffer); return { id: c.id, archivo: f }; });
      delete rn.capturas;
      porPagina.push({ indice: p.indice, qw: rq, nav: rn });
      console.log(`QualWeb ${rq.resultados.length}, axe/Playwright ${rn.resultados.length} resultados (${((Date.now() - t) / 1000).toFixed(1)} s)${rn.avisos.length ? ' · avisos: ' + rn.avisos.join('; ') : ''}`);
    }
  } finally { await qw.cerrar(); await nav.cerrar(); }
  if (qw.errores.length) console.log('Erros do QualWeb:', qw.errores);

  if (!porPagina.length) {
    if (srv) await srv.cerrar();
    throw new Error(`Nenhuma página pôde ser analisada. ${[...new Set(paginas.map((p) => carregar.motivo(p.falha, 'pt')))].join(' ')}`);
  }

  // ---- Consolidação e relatórios
  progreso({ fase: 'consolidar' });
  const cfg = lerConfig();
  const base = srv ? srv.url : null;
  const leituraNvda = o.nvda ? nvda.leer(o.nvda) : null;
  const datos = consolidar({ paginas, porPagina, sensibles: cfg.sensibles, descartes: cfg.descartes, base, nvda: leituraNvda });
  const configTexto = cfg.texto;
  fs.writeFileSync(path.join(saida, 'brutos.json'), JSON.stringify({ base, porPagina, nvda: leituraNvda }));
  const limpo = { proyecto, fecha, idioma: o.idioma, versiones, configuracion: configTexto, paginas: paginas.map(({ html: _h, almacenamiento: _a, ...r }) => r), ...datos };
  fs.writeFileSync(path.join(saida, 'resultados.json'), JSON.stringify(limpo, null, 1));
  gravarValidacao(saida, limpo);
  if (!o.semEvidencias) {
    // Capturas dos problemas já consolidados; não altera resultados nem decisões
    console.log('A guardar as capturas de ecrã dos problemas…');
    const ev = await evidencias.capturar({ datos, paginas, chrome, saida, progreso });
    console.log(`Evidências: ${ev.guardadas} de ${ev.total} capturas guardadas em ${path.join(saida, 'evidencias')}`);
  }
  await gerarRelatorios({ datos, paginas, idioma: o.idioma, proyecto, fecha, vers: versiones, saida, formatos: o.formatos, chrome, configTexto });
  if (srv) await srv.cerrar();

  const r = datos.resumen;
  console.log(`\nConcluído em ${((Date.now() - t0) / 1000).toFixed(0)} s. ${r.resultadosBrutos} resultados brutos → ${r.patrones.confirmado} erros confirmados, ${r.patrones.validar} a validar, ${r.patrones.descartado} descartados (problemas distintos; ${r.problemas.confirmado + r.problemas.validar + r.problemas.descartado} por página); ${r.buenasPracticas} de boas práticas.`);
  console.log(`Critérios: ${Object.entries(r.criterios).map(([k, v]) => `${TEXTOS.pt.estadosCriterio[k]} ${v}`).join(' · ')}`);
  console.log(`Resultados em ${saida}`);
  progreso({ fase: 'fin', resumen: r, saida, idioma: o.idioma });
})().catch((e) => { console.error('\nErro:', e.message); process.exit(1); });
