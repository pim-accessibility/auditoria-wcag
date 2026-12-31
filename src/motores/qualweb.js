'use strict';
// Motor principal: QualWeb (ACT, técnicas WCAG y buenas prácticas) con el driver Playwright.
const path = require('path');
const { chromium } = require('playwright');
const { QualWeb } = require('@qualweb/core');
const { ACTRules } = require('@qualweb/act-rules');
const { WCAGTechniques } = require('@qualweb/wcag-techniques');
const { BestPractices } = require('@qualweb/best-practices');
const { PlaywrightDriver } = require('@qualweb/playwright-driver');
const { COMPUESTA_DE } = require('../mapeo');
const versiones = require('../versiones');
const carregar = require('../carregar');
const cookies = require('../cookies');
const { limitador } = require('../paralelo');

// O QualWeb volta a pedir o código-fonte fora do browser, sem sessão: numa página privada receberia a de login e algumas regras avaliariam essa.
// Para os endereços com sessão, esse pedido não se faz e o QualWeb usa a resposta que o browser recebeu
const { QualwebPage } = require(path.join(path.dirname(require.resolve('@qualweb/core')), 'lib', 'QualwebPage.object.js'));
const comSessao = new Set(), pedirFonte = QualwebPage.prototype.getSourceHtml;
QualwebPage.prototype.getSourceHtml = async function (...a) { return comSessao.has(this.url) ? undefined : pedirFonte.apply(this, a); };

const VEREDICTO = { failed: 'fallo', warning: 'revisar', passed: 'correcto', inapplicable: 'no-aplicable' };

async function crear({ chrome, viewport, limite: correr = limitador(1) }) {
  // Um browser para todas as páginas. Se uma avaliação falhar, as seguintes usam outro e este fecha-se quando a última que o usa acabar
  let atual = null;
  const arrancar = async () => {
    const v = { usos: 0, velho: false, browser: chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) }) };
    v.browser.catch(() => { if (atual === v) atual = null; }); atual = v; await v.browser; return v;
  };
  const fechar = async (v) => { const b = await v.browser.catch(() => null); if (b) await b.close().catch(() => {}); };
  const reformar = (v) => { v.velho = true; if (atual === v) atual = null; };
  const largar = async (v) => { v.usos--; if (v.velho && !v.usos) await fechar(v); };
  await arrancar();
  const errores = [];

  // Cada avaliação tem o seu QualWeb (fila, tarefa e erros próprios): o núcleo guarda a tarefa em curso na instância e duas páginas trocariam resultados
  async function correrUma(pagina, opciones) {
    const v = atual || (await arrancar()); v.usos++;
    let erro = null, limite = null, qw = null;
    try {
      const browser = await v.browser, partilhado = { newContext: (o) => browser.newContext({ ...o, ...carregar.opcoesSessao(pagina) }), close: async () => {} };
      qw = new QualWeb(undefined, new PlaywrightDriver({ launcher: { launch: async () => partilhado } }));
      // O gestor de plugins do QualWeb não espera pelas funções assíncronas: aqui só se trocam, de forma síncrona, as funções de carga
      // da página por outras que injetam a sessão, navegam e esperam pelo conteúdo dinâmico antes de as regras correrem.
      qw.use({
        beforePageLoad: (page) => {
          for (const nome of ['goto', 'setContent']) {
            const original = page[nome].bind(page);
            page[nome] = async (...a) => {
              carregar.vigiar(page.nativePage);
              await carregar.injetarSessao(page.nativePage, pagina);
              const resp = await original(...a);
              limite = await carregar.estabilizar(page.nativePage, pagina);
              // Um ecrã de bloqueio analisado como se fosse a página daria erros que não são dela
              if (nome === 'goto') { await carregar.conferir(page.nativePage, resp, pagina); if (await cookies.tratar(page.nativePage, pagina)) await carregar.repor(page.nativePage, pagina); }
              return resp;
            };
          }
        }
      });
      // Com a espera pelo conteúdo dinâmico, os 60 s que o QualWeb dá por página ficariam curtos em sites lentos
      await qw.start({ timeout: 120000 }); qw.pool.onTaskError((e) => { erro = e; });
      // Por omissão, o QualWeb apresenta-se como um Chrome 89 simulado, que alguns sites bloqueiam: usa-se a identificação verdadeira do browser
      v.agente = v.agente || (async () => { const c = await browser.newContext(); try { return await (await c.newPage()).evaluate(() => navigator.userAgent); } finally { await c.close(); } })();
      const inf = Object.values(await qw.evaluate({ ...opciones, viewport: { ...opciones.viewport, userAgent: await v.agente } }))[0] || null;
      if (!inf) throw erro || new Error('El QualWeb no devolvió informe');
      return { inf, limite };
    } catch (e) { reformar(v); throw e; } // o browser pode ter ficado em mau estado
    finally { if (qw) await qw.stop().catch(() => {}); await largar(v); }
  }

  async function evaluar(pagina) {
    let inf = null, limite = null, falha = null;
    if (pagina.login) comSessao.add(pagina.url);
    for (let intento = 0; intento < 2 && !inf; intento++) {
      const opciones = {
        translate: 'en',
        log: { console: false },
        modules: [new ACTRules(), new WCAGTechniques(), new BestPractices()],
        viewport: { mobile: false, landscape: true, width: viewport.width, height: viewport.height },
        ...(pagina.html ? { html: pagina.html } : { url: encodeURIComponent(pagina.url) }) // o QualWeb descodifica-o uma vez: sem isto, «%23» ou «%26» abririam outro endereço
      };
      try { ({ inf, limite } = await correr(() => correrUma(pagina, opciones))); } catch (e) { falha = carregar.curto(e); }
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

  return { evaluar, cerrar: async () => { if (atual) await fechar(atual); }, errores };
}

module.exports = { crear };
