'use strict';
// Motor principal: QualWeb (ACT, técnicas WCAG y buenas prácticas) con el driver Playwright.
const { QualWeb } = require('@qualweb/core');
const { ACTRules } = require('@qualweb/act-rules');
const { WCAGTechniques } = require('@qualweb/wcag-techniques');
const { BestPractices } = require('@qualweb/best-practices');
const { PlaywrightDriver } = require('@qualweb/playwright-driver');
const { COMPUESTA_DE } = require('../mapeo');
const versiones = require('../versiones');
const carregar = require('../carregar');

const VEREDICTO = { failed: 'fallo', warning: 'revisar', passed: 'correcto', inapplicable: 'no-aplicable' };

async function crear({ chrome, viewport }) {
  const driver = new PlaywrightDriver({ browser: 'chromium', launchOptions: { headless: true, ...(chrome ? { executablePath: chrome } : {}) } });
  const qw = new QualWeb(undefined, driver);
  let atual = {}, erroTarea = null, limite = null;
  // O gestor de plugins do QualWeb não espera pelas funções assíncronas: aqui só se trocam, de forma síncrona, as funções de carga
  // da página por outras que injetam a sessão, navegam e esperam pelo conteúdo dinâmico antes de as regras correrem.
  qw.use({
    beforePageLoad: (page) => {
      const pagina = atual;
      for (const nome of ['goto', 'setContent']) {
        const original = page[nome].bind(page);
        page[nome] = async (...a) => {
          carregar.vigiar(page.nativePage);
          await carregar.injetarSessao(page.nativePage, pagina);
          const resp = await original(...a);
          limite = await carregar.estabilizar(page.nativePage, pagina.espera);
          return resp;
        };
      }
    }
  });
  // Com a espera pelo conteúdo dinâmico, os 60 s que o QualWeb dá por página ficariam curtos em sites lentos
  const arrancar = async () => { await qw.start({ timeout: 120000 }); qw.pool.onTaskError((e) => { erroTarea = e; }); };
  await arrancar();
  const errores = [];

  async function evaluar(pagina) {
    atual = pagina;
    const opciones = {
      translate: 'en',
      log: { console: false },
      modules: [new ACTRules(), new WCAGTechniques(), new BestPractices()],
      viewport: { mobile: false, landscape: true, width: viewport.width, height: viewport.height }
    };
    if (pagina.html) opciones.html = pagina.html; else opciones.url = pagina.url;
    let inf = null, falha = null;
    for (let intento = 0; intento < 2 && !inf; intento++) {
      try {
        if (intento) { await qw.stop().catch(() => {}); await arrancar(); } // o browser pode ter ficado em mau estado
        erroTarea = null; limite = null;
        inf = Object.values(await qw.evaluate(opciones))[0] || null;
        if (!inf) falha = erroTarea ? carregar.curto(erroTarea) : 'El QualWeb no devolvió informe';
      } catch (e) { falha = carregar.curto(e); }
    }
    if (!inf) { errores.push({ pagina: pagina.indice, error: falha }); return { resultados: [], ejecucion: [], correctos: [], falha }; }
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
    return { resultados, ejecucion, correctos, ...(limite ? { limites: [limite] } : {}) };
  }

  return { evaluar, cerrar: async () => { await qw.stop(); }, errores };
}

module.exports = { crear };
