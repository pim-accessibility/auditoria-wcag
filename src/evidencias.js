'use strict';
// Capturas de ecrã como evidência dos problemas já consolidados.
// Corre depois da consolidação e não altera nenhum resultado nem decisão: só fotografa os elementos
// que o relatório mostra (até 10 ocorrências por padrão e a primeira ocorrência de cada problema por página),
// na mesma vista em que o teste foi feito (1366 px, 320 px, 320×256 ou 390×844).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const carregar = require('./carregar');

const MAX_POR_PATRON = 10; // igual a MAX_OCURRENCIAS do relatório HTML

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

// Desenha uma moldura à volta do elemento, fora dele, para não alterar as cores medidas nem tapar o foco
const MARCAR = (el) => {
  const r = el.getBoundingClientRect();
  const d = document.createElement('div');
  d.id = '__evidencia_marco';
  Object.assign(d.style, { position: 'fixed', left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px`,
    border: '3px dashed #d0006f', boxSizing: 'border-box', pointerEvents: 'none', zIndex: '2147483647' });
  document.documentElement.appendChild(d);
};
const DESMARCAR = () => { const d = document.getElementById('__evidencia_marco'); if (d) d.remove(); };

async function capturar({ datos, paginas, chrome, saida, progreso = () => {} }) {
  const dir = path.join(saida, 'evidencias');
  fs.mkdirSync(dir, { recursive: true });
  const lista = alvos(datos);
  const indice = {};
  const porPagina = new Map();
  for (const a of lista) {
    const k = `${a.pagina}|${nomeModo(a.modo)}`;
    if (!porPagina.has(k)) porPagina.set(k, []);
    porPagina.get(k).push(a);
  }
  const b = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  let feitas = 0, n = 0;
  try {
    for (const grupo of porPagina.values()) {
      const pg = paginas[grupo[0].pagina];
      const ctx = await b.newContext({ viewport: grupo[0].modo.vista, reducedMotion: 'reduce', serviceWorkers: 'block' });
      try {
        if (pg.almacenamiento) await ctx.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, pg.almacenamiento);
        const page = await ctx.newPage();
        if (pg.html) await page.setContent(pg.html, { waitUntil: 'load' }); else await carregar.abrir(page, pg.url);
        await page.waitForTimeout(pg.espera || 1500);
        for (const a of grupo) {
          const nome = `p${String(a.pagina + 1).padStart(2, '0')}-${String(++n).padStart(4, '0')}.jpg`;
          const reg = { pagina: a.pagina, regla: a.grupo, xpath: a.xpath, vista: `${a.modo.vista.width}×${a.modo.vista.height}`, foco: !!a.modo.foco };
          try {
            await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
            let caixa = null;
            if (a.xpath) {
              const h = await page.evaluateHandle((x) => document.evaluate(x, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue, a.xpath);
              const el = h.asElement();
              if (!el) throw new Error('elemento não encontrado');
              await el.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center' }));
              if (a.modo.foco) await el.focus();
              await page.waitForTimeout(120);
              caixa = await el.boundingBox();
              if (!caixa || caixa.width < 1 || caixa.height < 1) throw new Error('elemento não visível');
              await el.evaluate(MARCAR);
            }
            const vw = a.modo.vista.width, vh = a.modo.vista.height;
            let clip;
            if (!caixa || a.modo.ecra) clip = { x: 0, y: 0, width: vw, height: vh };
            else {
              const m = 24, x = Math.max(0, caixa.x - m), y = Math.max(0, caixa.y - m);
              clip = { x, y, width: Math.max(1, Math.min(vw, caixa.x + caixa.width + m) - x), height: Math.max(1, Math.min(vh, caixa.y + caixa.height + m) - y) };
            }
            await page.screenshot({ path: path.join(dir, nome), clip, type: 'jpeg', quality: 72 });
            await page.evaluate(DESMARCAR);
            indice[a.clave] = { ...reg, archivo: `evidencias/${nome}` };
          } catch (e) {
            await page.evaluate(DESMARCAR).catch(() => {});
            indice[a.clave] = { ...reg, archivo: null, motivo: e.message.split('\n')[0].slice(0, 120) };
          }
          progreso({ fase: 'evidencias', i: ++feitas, n: lista.length });
        }
      } catch (e) {
        for (const a of grupo) if (!indice[a.clave]) { indice[a.clave] = { pagina: a.pagina, regla: a.grupo, xpath: a.xpath, archivo: null, motivo: `página: ${e.message.split('\n')[0].slice(0, 100)}` }; progreso({ fase: 'evidencias', i: ++feitas, n: lista.length }); }
      } finally { await ctx.close(); }
    }
  } finally { await b.close(); }
  fs.writeFileSync(path.join(dir, 'indice.json'), JSON.stringify(indice, null, 1));
  return { total: lista.length, guardadas: Object.values(indice).filter((v) => v.archivo).length };
}

// Lê o índice de uma pasta de auditoria (vazio se não houver evidências)
function leer(saida) {
  try { return JSON.parse(fs.readFileSync(path.join(saida, 'evidencias', 'indice.json'), 'utf8')); } catch (e) { return {}; }
}
// Ficheiro de captura de uma ocorrência, ou null
const buscar = (indice, pagina, grupo, xpath) => { const v = indice && indice[clave(pagina, grupo, xpath)]; return v && v.archivo ? v.archivo : null; };

module.exports = { capturar, leer, buscar, clave };
