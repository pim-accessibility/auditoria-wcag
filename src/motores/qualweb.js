'use strict';
// Motor principal: QualWeb (ACT, técnicas WCAG y buenas prácticas) con el driver Playwright.
const { QualWeb } = require('@qualweb/core');
const { ACTRules } = require('@qualweb/act-rules');
const { WCAGTechniques } = require('@qualweb/wcag-techniques');
const { BestPractices } = require('@qualweb/best-practices');
const { PlaywrightDriver } = require('@qualweb/playwright-driver');
const { COMPUESTA_DE } = require('../mapeo');
const versiones = require('../versiones');

const VEREDICTO = { failed: 'fallo', warning: 'revisar', passed: 'correcto', inapplicable: 'no-aplicable' };

async function crear({ chrome, viewport }) {
  const driver = new PlaywrightDriver({ browser: 'chromium', launchOptions: { headless: true, ...(chrome ? { executablePath: chrome } : {}) } });
  const qw = new QualWeb(undefined, driver);
  const estado = { almacenamiento: null };
  // Sesión: el almacenamiento local capturado se inyecta antes de cargar cada página (plugin oficial beforePageLoad)
  qw.use({
    beforePageLoad: async (page) => {
      if (estado.almacenamiento) await page.nativePage.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, estado.almacenamiento);
    }
  });
  await qw.start();
  const errores = [];

  async function evaluar(pagina) {
    estado.almacenamiento = pagina.almacenamiento || null;
    const opciones = {
      translate: 'en',
      log: { console: false },
      modules: [new ACTRules(), new WCAGTechniques(), new BestPractices()],
      viewport: { mobile: false, landscape: true, width: viewport.width, height: viewport.height }
    };
    if (pagina.html) opciones.html = pagina.html; else opciones.url = pagina.url;
    let informes;
    try { informes = await qw.evaluate(opciones); } catch (e) { errores.push({ pagina: pagina.indice, error: String(e) }); return { resultados: [], ejecucion: [], correctos: [] }; }
    const inf = Object.values(informes)[0];
    if (!inf) { errores.push({ pagina: pagina.indice, error: 'El QualWeb no devolvió informe' }); return { resultados: [], ejecucion: [], correctos: [] }; }
    const resultados = [], ejecucion = [], correctos = [];
    for (const [modulo, m] of Object.entries(inf.modules)) {
      for (const [codigo, a] of Object.entries(m.assertions)) {
        if (COMPUESTA_DE[codigo]) continue; // regla atómica: su resultado ya está en la compuesta
        const criteriosPropios = (a.metadata['success-criteria'] || []).map((s) => s.name);
        const act = modulo === 'act-rules' ? a.mapping || null : null;
        const regla = `qualweb:${codigo}`;
        ejecucion.push({ pagina: pagina.indice, herramienta: 'qualweb', regla, act, criteriosPropios, resultado: a.metadata.outcome, n: { correcto: a.metadata.passed, fallo: a.metadata.failed, revisar: a.metadata.warning, noAplicable: a.metadata.inapplicable } });
        for (const r of a.results || []) {
          const v = VEREDICTO[r.verdict];
          const els = r.elements && r.elements.length ? r.elements : [{}];
          for (const el of els) {
            const base = { pagina: pagina.indice, herramienta: 'qualweb', version: versiones.qualweb, modulo, tecnica: modulo === 'wcag-techniques' ? a.mapping || null : null, regla, codigoRegla: codigo, nombreRegla: a.name, act, criteriosPropios, codigoResultado: r.resultCode, mensaje: r.description, elemento: { selector: el.pointer || null, html: el.htmlCode || null } };
            if (v === 'correcto') correctos.push(base);
            else if (v === 'fallo' || v === 'revisar') resultados.push({ ...base, veredicto: v });
          }
        }
      }
    }
    return { resultados, ejecucion, correctos };
  }

  return { evaluar, cerrar: async () => { await qw.stop(); }, errores };
}

module.exports = { crear };
