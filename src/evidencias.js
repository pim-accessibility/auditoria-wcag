'use strict';
// Capturas de ecrã como evidência dos problemas já consolidados.
// Corre depois da consolidação e não altera nenhum resultado nem decisão: só fotografa os elementos
// que os relatórios mostram (até 10 ocorrências por padrão e a primeira ocorrência de cada problema por página),
// na mesma vista em que o teste foi feito (1366 px, 320 px, 320×256 ou 390×844).
const fs = require('fs');
const path = require('path');
const { gravar } = require('./gravar');
const { chromium } = require('playwright');
const carregar = require('./carregar');
const { PREFIXO } = require('./cookies');
const localizador = require('./localizador');
const { limitador } = require('./paralelo');

const MAX_POR_PATRON = 10; // o Excel liga-as; o relatório HTML mostra no máximo uma por problema

// Vista e forma de captura de cada regra; o resto: elemento a 1366 px
const MODOS = {
  'playwright:barras-fijas-320x256': { vista: { width: 320, height: 256 }, ecra: true },
  'playwright:reflow-320': { vista: { width: 320, height: 800 }, ecra: true },
  'playwright:foco-tapado': { vista: { width: 390, height: 844 }, ecra: true, foco: true },
  'playwright:foco-sin-indicador': { vista: { width: 1366, height: 768 }, foco: true },
  'playwright:trampa-teclado': { vista: { width: 1366, height: 768 }, foco: true }
};
const NORMAL = { vista: { width: 1366, height: 768 } };
const modoDe = (grupo) => MODOS[grupo] || NORMAL;
const nomeModo = (m) => `${m.vista.width}x${m.vista.height}${m.foco ? '-foco' : ''}${m.ecra ? '-ecra' : ''}`;

// Chave estável: não depende dos IDs dos problemas, por isso serve também depois de --regenerar
const clave = (pagina, grupo, xpath) => `${pagina}|${nomeModo(modoDe(grupo))}|${xpath || ''}`;

function alvos(datos) {
  const m = new Map();
  const add = (pagina, grupo, o) => {
    if (pagina == null) return;
    const k = clave(pagina, grupo, o.xpath);
    if (!m.has(k)) m.set(k, { clave: k, pagina, grupo, xpath: o.xpath || null, modo: modoDe(grupo) });
  };
  for (const g of datos.patrones) for (const o of g.ocurrencias.slice(0, MAX_POR_PATRON)) add(o.paginas[0], g.grupo, o);
  for (const p of datos.problemas) if (p.ocurrencias[0]) add(p.pagina, p.grupo, p.ocurrencias[0]);
  return [...m.values()];
}

// Desenha uma moldura à volta do elemento, fora dele, para não alterar as cores medidas nem tapar o foco.
// Fica no documento principal, com as coordenadas da janela: serve também para elementos dentro de iframes
const MARCAR = (r) => {
  const d = document.createElement('div');
  d.id = '__evidencia_marco';
  Object.assign(d.style, { position: 'fixed', left: `${r.x - 6}px`, top: `${r.y - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px`,
    border: '3px dashed #d0006f', boxSizing: 'border-box', pointerEvents: 'none', zIndex: '2147483647' });
  document.documentElement.appendChild(d);
};
const DESMARCAR = () => { const d = document.getElementById('__evidencia_marco'); if (d) d.remove(); };

// Uma página que deixa de responder não prende as outras capturas
const PRAZO = 120000, MAX_POR_CARGA = 60;

// «semCapturas»: páginas que já não se podem abrir como foram analisadas: ficam com as capturas que já tinham ou, sem elas, no índice com o motivo.
// «conservar»: o índice que está na pasta é desta auditoria: só se tira o que ainda lá falta
// «navegador»: browser já aberto (só se abre outro se faltar). «limite»: função correr partilhada pela auditoria (ver paralelo.js)
async function capturar({ datos, paginas, chrome, saida, progreso = () => {}, navegador = null, limite: correr = limitador(1), semCapturas = [], conservar = false }) {
  const dir = path.join(saida, 'evidencias');
  fs.mkdirSync(dir, { recursive: true });
  const lista = alvos(datos);
  const porModo = new Map();
  for (const a of lista) {
    const k = `${a.pagina}|${nomeModo(a.modo)}`;
    if (!porModo.has(k)) porModo.set(k, []);
    porModo.get(k).push(a);
  }
  // Nomes e índice decididos antes de começar: não dependem da ordem em que as capturas terminam
  const ordenados = [...porModo.values()].flat(), registos = new Map();
  // O que já cá estava não se repete nem se substitui: os nomes novos saltam os que estão em uso
  const antes = leer(saida), guardados = Object.fromEntries(Object.entries(antes).filter(([, v]) => v && (conservar || semCapturas.includes(v.pagina)) && v.archivo && fs.existsSync(path.join(saida, v.archivo)))), usados = new Set(Object.values(guardados).map((v) => v.archivo));
  // Um motivo já conhecido também se conserva enquanto não houver outro melhor
  const motivoAntes = (a) => { const v = antes[a.clave]; return v && (conservar || semCapturas.includes(a.pagina)) && !v.archivo && v.motivo ? v : null; };
  let num = 0; for (const a of ordenados) { do a.nome = `p${String(a.pagina + 1).padStart(2, '0')}-${String(++num).padStart(4, '0')}.jpg`; while (usados.has(`evidencias/${a.nome}`)); }
  const porTirar = ordenados.filter((a) => !guardados[a.clave]);
  // Uma só carga por página e dimensão: primeiro as capturas normais e depois as que dão o foco, que pode alterar a página
  const grupos = new Map();
  for (const a of [...porTirar.filter((x) => !x.modo.foco), ...porTirar.filter((x) => x.modo.foco)]) {
    // Os elementos do aviso de cookies só existem com ele aberto
    const noAviso = !!a.xpath && a.xpath.startsWith(PREFIXO);
    const k = `${a.pagina}|${a.modo.vista.width}x${a.modo.vista.height}${noAviso ? '|aviso' : ''}`; a.noAviso = noAviso;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  }
  // Um grupo grande reparte-se por várias cargas, para não ficar um só lugar a trabalhar. As de foco ficam na última, depois das normais
  for (const [k, g] of [...grupos]) { const n = Math.ceil(g.length / MAX_POR_CARGA); if (n > 1) { grupos.delete(k); const t = Math.ceil(g.length / n); for (let i = 0; i < n; i++) grupos.set(`${k}|${i}`, g.slice(i * t, (i + 1) * t)); } }
  const proprio = !porTirar.some((a) => !semCapturas.includes(a.pagina)) || (navegador && navegador.isConnected()) ? null : await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  const b = proprio || navegador;
  let feitas = 0;
  const anotar = (a, reg) => { registos.set(a.clave, reg); progreso({ fase: 'evidencias', i: ++feitas, n: porTirar.length }); };
  const fotografar = async (grupo) => {
    if (semCapturas.includes(grupo[0].pagina)) { for (const a of grupo) anotar(a, motivoAntes(a) || { pagina: a.pagina, regla: a.grupo, xpath: a.xpath, archivo: null, motivo: 'a auditoria parou antes desta captura e a página já não se pode abrir como foi analisada' }); return; }
    const p0 = paginas[grupo[0].pagina], pg = grupo[0].noAviso ? { ...p0, manterCookies: true, consentimento: null, carga: null } : p0;
    let ctx = null, t = null, expirou = false; const porque = (e, n) => (expirou ? `sem resposta em ${PRAZO / 1000} s` : e.message.split('\n')[0].slice(0, n));
    const renovar = () => { clearTimeout(t); t = setTimeout(() => { expirou = true; ctx.close().catch(() => {}); }, PRAZO); };
    try {
      ctx = await b.newContext({ viewport: grupo[0].modo.vista, reducedMotion: 'reduce', serviceWorkers: 'block', ...carregar.opcoesSessao(pg) }); renovar();
      await carregar.injetarSessao(ctx, pg);
      await ctx.addInitScript(carregar.FONTE_CALMA);
      const page = await ctx.newPage();
      await carregar.carregar(page, pg);
      for (const a of grupo) {
        renovar();
        const reg = { pagina: a.pagina, regla: a.grupo, xpath: a.xpath, vista: `${a.modo.vista.width}×${a.modo.vista.height}`, foco: !!a.modo.foco };
        try {
          await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
          let caixa = null;
          if (a.xpath) {
            const el = await localizador.manipular(page, a.noAviso ? a.xpath.slice(PREFIXO.length) : a.xpath);
            if (!el) throw new Error('elemento não encontrado');
            await el.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
            if (a.modo.foco) await el.focus();
            await carregar.assentar(page, 120);
            caixa = await el.boundingBox();
            if (!caixa || caixa.width < 1 || caixa.height < 1) throw new Error('elemento não visível');
            await page.evaluate(MARCAR, caixa);
          }
          const vw = a.modo.vista.width, vh = a.modo.vista.height;
          let clip;
          if (!caixa || a.modo.ecra) clip = { x: 0, y: 0, width: vw, height: vh };
          else {
            const m = 24, x = Math.max(0, caixa.x - m), y = Math.max(0, caixa.y - m);
            clip = { x, y, width: Math.max(1, Math.min(vw, caixa.x + caixa.width + m) - x), height: Math.max(1, Math.min(vh, caixa.y + caixa.height + m) - y) };
          }
          await page.screenshot({ path: path.join(dir, a.nome), clip, type: 'jpeg', quality: 72 });
          await page.evaluate(DESMARCAR);
          anotar(a, { ...reg, archivo: `evidencias/${a.nome}` });
        } catch (e) {
          await page.evaluate(DESMARCAR).catch(() => {});
          anotar(a, { ...reg, archivo: null, motivo: porque(e, 120) });
        }
      }
    } catch (e) {
      for (const a of grupo) if (!registos.has(a.clave)) anotar(a, { pagina: a.pagina, regla: a.grupo, xpath: a.xpath, archivo: null, motivo: `página: ${porque(e, 100)}` });
    } finally { clearTimeout(t); if (ctx) await ctx.close().catch(() => {}); }
  };
  // O índice grava-se antes de começar e no fim de cada grupo: se a auditoria parar, as capturas já feitas contam e as outras têm o motivo.
  // Construir e gravar não tem esperas pelo meio: dois grupos em paralelo nunca escrevem por cima um do outro
  const indexar = () => {
    const indice = { ...guardados, ...Object.fromEntries(ordenados.map((a) => [a.clave, guardados[a.clave] || registos.get(a.clave) || motivoAntes(a) || { pagina: a.pagina, regla: a.grupo, xpath: a.xpath, archivo: null, motivo: 'a auditoria parou antes desta captura' }])) };
    gravar(path.join(dir, 'indice.json'), JSON.stringify(indice, null, 1)); return indice;
  };
  const aMeio = () => { try { indexar(); } catch (e) { /* as capturas continuam; no fim volta a gravar-se e aí a falha é dita */ } };
  aMeio();
  try { await Promise.all([...grupos.values()].map((g) => correr(async () => { await fotografar(g); aMeio(); }))); } finally { if (proprio) await proprio.close(); }
  const indice = indexar();
  return { total: lista.length, guardadas: ordenados.filter((a) => indice[a.clave].archivo).length };
}

// Lê o índice de uma pasta de auditoria (vazio se não houver evidências)
function leer(saida) {
  try { return JSON.parse(fs.readFileSync(path.join(saida, 'evidencias', 'indice.json'), 'utf8')) || {}; } catch (e) { return {}; }
}
// Um índice que ficou de outra auditoria na mesma pasta não pode passar por ser desta
function esvaziar(saida) { const f = path.join(saida, 'evidencias', 'indice.json'); if (fs.existsSync(f)) gravar(f, '{}'); }
// Ficheiro de captura de uma ocorrência, ou null
const buscar = (indice, pagina, grupo, xpath) => { const v = indice && indice[clave(pagina, grupo, xpath)]; return v && v.archivo ? v.archivo : null; };

module.exports = { capturar, leer, esvaziar, buscar, clave };
