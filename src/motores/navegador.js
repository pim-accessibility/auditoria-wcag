'use strict';
// axe-core y comprobaciones Playwright sobre la misma página: lo que el QualWeb no evalúa
// (1.4.1, 2.5.8, reflow, foco, autenticación, arrastre) y la medición en píxeles del contraste sobre imagen.
const fs = require('fs');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const versiones = require('../versiones');
const { AXE } = require('../mapeo');
const carregar = require('../carregar');
const lector = require('./lector');
const complementares = require('./complementares');

const AXE_FUENTE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const AXE_ETIQUETAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const REGLAS_CONTRASTE = new Set(['qualweb:QW-ACT-R37', 'qualweb:QW-ACT-R76', 'qualweb:QW-WCAG-T31', 'axe:color-contrast', 'axe:color-contrast-enhanced']);

// Comprobaciones propias. Cada una declara su criterio: nunca se asocian a otro.
const PW = {
  'reflow-320': { criterios: ['1.4.10'], nombre: { es: 'Desplazamiento horizontal a 320 px de ancho', pt: 'Deslocamento horizontal a 320 px de largura' } },
  'barras-fijas-320x256': { criterios: ['1.4.10'], nombre: { es: 'Espacio libre a 320×256 con barras fijas', pt: 'Espaço livre a 320×256 com barras fixas' } },
  'trampa-teclado': { criterios: ['2.1.2'], nombre: { es: 'El foco no avanza con Tab', pt: 'O foco não avança com Tab' } },
  'foco-sin-indicador': { criterios: ['2.4.7'], nombre: { es: 'Sin cambio visual al recibir el foco', pt: 'Sem mudança visual ao receber o foco' } },
  'foco-tapado': { criterios: ['2.4.11'], nombre: { es: 'Elemento con foco totalmente tapado', pt: 'Elemento com foco totalmente tapado' } },
  'pegar-bloqueado': { criterios: ['3.3.8'], nombre: { es: 'Pegar bloqueado en un campo de autenticación', pt: 'Colar bloqueado num campo de autenticação' } },
  'autenticacion-sin-autocompletar': { criterios: ['3.3.8'], nombre: { es: 'Campo de autenticación sin autocomplete', pt: 'Campo de autenticação sem autocomplete' } },
  'captcha': { criterios: ['3.3.8'], nombre: { es: 'CAPTCHA detectado', pt: 'CAPTCHA detetado' } },
  'arrastre-candidato': { criterios: ['2.5.7'], nombre: { es: 'Elemento que se puede arrastrar', pt: 'Elemento que se pode arrastar' } },
  'contraste-pixeles': { criterios: ['1.4.3'], nombre: { es: 'Contraste medido en píxeles', pt: 'Contraste medido em píxeis' } }
};

Object.assign(PW, complementares.PWX);

const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const razon = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// XPath canónico: mismo nodo = misma clave para todas las herramientas
const FN_XPATH = `window.__xp = function (e) { if (!e || e.nodeType !== 1) return null; const p = []; for (; e && e.nodeType === 1; e = e.parentElement) { let i = 1; for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) i++; p.unshift(e.tagName.toLowerCase() + '[' + i + ']'); } return '/' + p.join('/'); };`;

async function crear({ chrome, viewport, leitor = true }) {
  const navegador = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });

  async function abrir(pagina, vp, comLeitor, { movimento = false, escala = 1 } = {}) {
    // bypassCSP como no driver do QualWeb: sites com CSP não bloqueiam a injeção do axe
    const ctx = await navegador.newContext({ viewport: vp, deviceScaleFactor: escala, reducedMotion: movimento ? 'no-preference' : 'reduce', bypassCSP: true, serviceWorkers: 'block' });
    if (pagina.almacenamiento) await ctx.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, pagina.almacenamiento);
    await ctx.addInitScript(FN_XPATH);
    if (comLeitor) await lector.preparar(ctx);
    const page = await ctx.newPage();
    if (pagina.html) await page.setContent(pagina.html, { waitUntil: 'load' }); else await carregar.abrir(page, pagina.url);
    await page.waitForTimeout(pagina.espera || 1500);
    await page.evaluate(FN_XPATH);
    return { ctx, page };
  }

  // Confirma que o endereço devolve o site (e não um erro ou um bloqueio) antes de gastar tempo a analisar
  async function verificar(pagina) {
    if (pagina.html) return { urlFinal: null };
    const ctx = await navegador.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
      if (pagina.almacenamiento) await ctx.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, pagina.almacenamiento);
      return await carregar.verificar(await ctx.newPage(), pagina.url);
    } finally { await ctx.close(); }
  }

  // Leitor de ecrã virtual, numa carga nova. Uma falha aqui não perde o resto da auditoria.
  async function lerPagina(pagina) {
    const { ctx, page } = await abrir(pagina, viewport, true);
    try { return await lector.ler(page); } finally { await ctx.close(); }
  }

  async function analizar(pagina, qw) {
    const resultados = [], ejecucion = [], correctos = [], avisos = [];
    const r = (regla, extra) => ({ pagina: pagina.indice, herramienta: 'playwright', version: versiones.playwrightTexto, regla: `playwright:${regla}`, codigoRegla: regla, nombreRegla: PW[regla].nombre.es, criteriosPropios: PW[regla].criterios, act: null, ...extra });
    const ej = (regla, resultado, n) => ejecucion.push({ pagina: pagina.indice, herramienta: 'playwright', regla: `playwright:${regla}`, act: null, criteriosPropios: PW[regla].criterios, resultado, n: n || {} });

    const { ctx, page } = await abrir(pagina, viewport);
    const xpaths = {};
    let medidas = {}, ayuda = [];
    try {
      // ---- 1. Resolver los selectores del QualWeb a XPath canónico
      const sels = [...new Set([...qw.resultados, ...qw.correctos].map((x) => x.elemento.selector).filter(Boolean))];
      Object.assign(xpaths, await page.evaluate((ss) => { const o = {}; for (const s of ss) { try { o[s] = window.__xp(document.querySelector(s)); } catch (e) { o[s] = null; } } return o; }, sels));

      // ---- 2. axe-core (solo etiquetas WCAG A/AA)
      await page.addScriptTag({ content: AXE_FUENTE });
      const ax = await page.evaluate(async (tags) => {
        const res = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] });
        const nodo = (n) => { let el = null; try { if (n.target.length === 1) el = document.querySelector(n.target[0]); } catch (e) {} return { selector: n.target.join(' >>> '), html: n.html, xpath: el ? window.__xp(el) : null, mensaje: n.failureSummary || '', datos: (n.any[0] && n.any[0].data) || null }; };
        const g = (l) => l.map((x) => ({ id: x.id, impacto: x.impact, nodos: x.nodes.map(nodo) }));
        return { violaciones: g(res.violations), incompletos: g(res.incomplete), correctos: res.passes.map((x) => ({ id: x.id, nodos: x.nodes.map(nodo) })), noAplicables: res.inapplicable.map((x) => x.id) };
      }, AXE_ETIQUETAS);
      const axeBase = (id) => ({ pagina: pagina.indice, herramienta: 'axe', version: versiones.axeTexto, regla: `axe:${id}`, codigoRegla: id, nombreRegla: id, act: (AXE[id] && AXE[id].act[0]) || null, criteriosPropios: (AXE[id] && AXE[id].criterios) || [] });
      for (const [lista, v] of [[ax.violaciones, 'fallo'], [ax.incompletos, 'revisar']]) for (const x of lista) {
        for (const n of x.nodos) resultados.push({ ...axeBase(x.id), veredicto: v, impacto: x.impacto, mensaje: n.mensaje, datos: n.datos, elemento: { selector: n.selector, html: n.html, xpath: n.xpath } });
      }
      const todas = new Set([...ax.violaciones, ...ax.incompletos, ...ax.correctos].map((x) => x.id));
      for (const id of todas) {
        const nf = (ax.violaciones.find((x) => x.id === id) || { nodos: [] }).nodos.length, nr = (ax.incompletos.find((x) => x.id === id) || { nodos: [] }).nodos.length, nc = (ax.correctos.find((x) => x.id === id) || { nodos: [] }).nodos.length;
        ejecucion.push({ pagina: pagina.indice, herramienta: 'axe', regla: `axe:${id}`, act: (AXE[id] && AXE[id].act[0]) || null, criteriosPropios: (AXE[id] && AXE[id].criterios) || [], resultado: nf ? 'failed' : nr ? 'warning' : 'passed', n: { fallo: nf, revisar: nr, correcto: nc } });
      }
      for (const id of ax.noAplicables) ejecucion.push({ pagina: pagina.indice, herramienta: 'axe', regla: `axe:${id}`, act: (AXE[id] && AXE[id].act[0]) || null, criteriosPropios: (AXE[id] && AXE[id].criterios) || [], resultado: 'inapplicable', n: {} });
      for (const x of ax.correctos) for (const n of x.nodos) if (n.xpath) correctos.push({ ...axeBase(x.id), elemento: { xpath: n.xpath } });

      // ---- 3. Contraste: ¿hay imagen debajo? y medición en píxeles
      const aMedir = new Map();
      for (const x of [...qw.resultados.map((q) => ({ ...q, elemento: { ...q.elemento, xpath: xpaths[q.elemento.selector] || null } })), ...resultados])
        if (REGLAS_CONTRASTE.has(x.regla) && x.elemento.xpath) aMedir.set(x.elemento.xpath, true);
      for (const xp of aMedir.keys()) medidas[xp] = await medirContraste(page, xp);
      // Texto sobre imagen que ninguna regla marcó (el QualWeb puede darlo por correcto sin ver la imagen)
      const candidatos = await page.evaluate((ya) => {
        const out = [];
        const tieneTexto = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        for (const e of document.querySelectorAll('body *')) {
          if (out.length >= 200) break;
          if (!tieneTexto(e) || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE)$/.test(e.tagName)) continue;
          const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
          if (r.width < 2 || r.height < 2 || s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0 || e.closest('[hidden]')) continue;
          const xp = window.__xp(e); if (ya.includes(xp)) continue;
          let sobre = false;
          for (let a = e; a && !sobre; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.backgroundImage !== 'none') sobre = true; for (const ps of ['::before', '::after']) { const p = getComputedStyle(a, ps); if (p.content !== 'none' && p.backgroundImage !== 'none') sobre = true; } if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent' && !sobre) break; }
          if (!sobre) { const pr = e.parentElement; if (pr && [...pr.parentElement ? pr.parentElement.querySelectorAll('img,video,canvas,picture') : []].some((m) => { const q = m.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; })) sobre = true; }
          if (sobre) out.push(xp);
        }
        return out;
      }, [...aMedir.keys()]);
      let bajoMinimo = 0;
      for (const xp of candidatos) {
        const m = await medirContraste(page, xp); if (!m || !m.sobreImagen) continue;
        medidas[xp] = m;
        if (m.p90 < m.minimo) { bajoMinimo++; const h = await page.evaluate((x) => { const e = document.evaluate(x, document, null, 9, null).singleNodeValue; return e ? e.outerHTML.slice(0, 300) : ''; }, xp); resultados.push(r('contraste-pixeles', { veredicto: 'fallo', mensaje: `Texto sobre imagen sin resultado de las reglas: ${m.p90}:1 en el percentil 90 del fondo (mínimo ${m.minimo}:1).`, elemento: { xpath: xp, html: h } })); }
      }
      ej('contraste-pixeles', !aMedir.size && !candidatos.length ? 'inapplicable' : bajoMinimo ? 'failed' : 'passed', { medidos: aMedir.size + candidatos.length, bajoMinimo });

      // ---- 4. Autenticación (3.3.8)
      const aut = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll('input[type=password], input[autocomplete~="one-time-code"], input[autocomplete~="username"], input[autocomplete~="current-password"], input[autocomplete~="new-password"]').forEach((i) => {
          const dt = new DataTransfer(); dt.setData('text/plain', 'Prueba123');
          const ok = i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          out.push({ xpath: window.__xp(i), html: i.outerHTML.slice(0, 300), tipo: i.type, autocomplete: i.getAttribute('autocomplete'), pegar: ok });
        });
        const captcha = [...document.querySelectorAll('iframe')].filter((f) => /recaptcha|hcaptcha|turnstile|captcha/i.test(f.src)).map((f) => ({ xpath: window.__xp(f), html: f.outerHTML.slice(0, 300) }));
        return { campos: out, captcha };
      });
      if (!aut.campos.length && !aut.captcha.length) ej('pegar-bloqueado', 'inapplicable');
      else {
        let fallos = 0;
        for (const c of aut.campos) {
          if (!c.pegar) { fallos++; resultados.push(r('pegar-bloqueado', { veredicto: 'fallo', mensaje: 'El evento paste se cancela (preventDefault).', elemento: { xpath: c.xpath, html: c.html } })); }
          if (c.tipo === 'password' && !c.autocomplete) resultados.push(r('autenticacion-sin-autocompletar', { veredicto: 'revisar', mensaje: 'Campo de contraseña sin atributo autocomplete.', elemento: { xpath: c.xpath, html: c.html } }));
        }
        for (const c of aut.captcha) resultados.push(r('captcha', { veredicto: 'revisar', mensaje: 'Iframe de CAPTCHA: comprobar que hay una alternativa sin prueba cognitiva.', elemento: c }));
        ej('pegar-bloqueado', fallos ? 'failed' : 'passed', { campos: aut.campos.length });
      }

      // ---- 5. Candidatos de arrastre (2.5.7), por los listeners registrados (CDP)
      try {
        const cdp = await ctx.newCDPSession(page);
        const glob = await cdp.send('Runtime.evaluate', { expression: 'window' });
        const gl = (await cdp.send('DOMDebugger.getEventListeners', { objectId: glob.result.objectId })).listeners.map((l) => l.type);
        const doc = await cdp.send('Runtime.evaluate', { expression: 'document' });
        const dl = (await cdp.send('DOMDebugger.getEventListeners', { objectId: doc.result.objectId, depth: -1, pierce: true })).listeners;
        const mueve = (t) => /^(pointermove|mousemove|touchmove|drag|dragstart)$/.test(t);
        const hayMovGlobal = gl.some(mueve) || dl.some((l) => mueve(l.type) && !l.backendNodeId);
        const porNodo = new Map();
        for (const l of dl) if (l.backendNodeId) { const s = porNodo.get(l.backendNodeId) || new Set(); s.add(l.type); porNodo.set(l.backendNodeId, s); }
        let n = 0;
        for (const [bid, tipos] of porNodo) {
          const baja = ['pointerdown', 'mousedown', 'touchstart', 'dragstart'].some((t) => tipos.has(t));
          if (!baja || !([...tipos].some(mueve) || hayMovGlobal || tipos.has('dragstart'))) continue;
          const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: bid });
          const d = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function(){ if (this.nodeType!==1) return null; const r=this.getBoundingClientRect(); if(!r.width) return null; return { xpath: window.__xp(this), html: this.outerHTML.slice(0,300) }; }', returnByValue: true });
          if (d.result.value) { n++; resultados.push(r('arrastre-candidato', { veredicto: 'revisar', mensaje: `Escucha ${[...tipos].filter((t) => /pointer|mouse|touch|drag/.test(t)).join(', ')}. Comprobar si hay una alternativa de un solo puntero.`, elemento: d.result.value })); }
        }
        const dr = await page.evaluate(() => [...document.querySelectorAll('[draggable="true"]')].map((e) => ({ xpath: window.__xp(e), html: e.outerHTML.slice(0, 300) })));
        for (const e of dr) { n++; resultados.push(r('arrastre-candidato', { veredicto: 'revisar', mensaje: 'Elemento con draggable="true".', elemento: e })); }
        ej('arrastre-candidato', n ? 'warning' : 'inapplicable', { candidatos: n });
      } catch (e) { avisos.push('arrastre: ' + e.message); }

      // ---- 6. Ayuda (3.2.6): secuencia de mecanismos de ayuda en cabecera y pie, para comparar entre páginas
      ayuda = await page.evaluate(() => {
        const re = /ayuda|contacto|preguntas frecuentes|faq|help|contact|ajuda|contactos|perguntas frequentes|^tel:|^mailto:|chat/i;
        return [...document.querySelectorAll('a[href],button')].filter((e) => e.getClientRects().length && (e.closest('header,footer,[role=banner],[role=contentinfo]')))
          .map((e) => ({ t: (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '), h: e.getAttribute('href') || '', z: e.closest('header,[role=banner]') ? 'cabecera' : 'pie' }))
          .filter((x) => re.test(x.t) || re.test(x.h)).map((x) => `${x.z}: ${x.t || x.h}`);
      });

      // ---- 7. Teclado a 1366: trampa e indicador de foco
      const recorrido = await recorrerTab(page, 150);
      if (recorrido.trampa) resultados.push(r('trampa-teclado', { veredicto: 'fallo', mensaje: `Tras ${recorrido.pasos} pulsaciones de Tab, el foco sigue en el mismo elemento.`, elemento: recorrido.trampa }));
      ej('trampa-teclado', recorrido.trampa ? 'failed' : recorrido.focos.length ? 'passed' : 'inapplicable', { focos: recorrido.focos.length });
      let sinIndicador = 0, comprobados = 0;
      for (const f of recorrido.focos.slice(0, 80)) {
        const v = await indicadorFoco(page, f.xpath);
        if (v === null) continue; comprobados++;
        if (!v.visible) { sinIndicador++; resultados.push(r('foco-sin-indicador', { veredicto: 'revisar', mensaje: `No cambia ningún píxel alrededor del elemento al recibir el foco${v.focusVisible ? '' : ' (el navegador no aplicó :focus-visible)'}.`, elemento: { xpath: f.xpath, html: f.html } })); }
      }
      ej('foco-sin-indicador', !comprobados ? 'inapplicable' : sinIndicador ? 'warning' : 'passed', { comprobados });

      // ---- 8. Reflow a 320 px y espacio libre a 320×256
      await page.setViewportSize({ width: 320, height: 640 }); await page.waitForTimeout(700);
      const rf = await page.evaluate(() => {
        const de = document.documentElement; const ancho = Math.max(de.scrollWidth, document.body.scrollWidth);
        const fuera = ancho > de.clientWidth + 2 ? [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || r.right <= de.clientWidth + 2) return false; if (getComputedStyle(e).position === 'fixed') return false; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return false; return true; }).slice(0, 5).map((e) => ({ xpath: window.__xp(e), html: e.outerHTML.slice(0, 200), derecha: Math.round(e.getBoundingClientRect().right) })) : [];
        return { ancho, visible: de.clientWidth, fuera };
      });
      if (rf.ancho > rf.visible + 2) for (const e of rf.fuera.length ? rf.fuera : [{ xpath: '/html[1]', html: '<html>' }]) resultados.push(r('reflow-320', { veredicto: 'fallo', mensaje: `Ancho del documento ${rf.ancho} px en un viewport de ${rf.visible} px${e.derecha ? `; el elemento acaba en ${e.derecha} px` : ''}.`, elemento: { xpath: e.xpath, html: e.html } }));
      ej('reflow-320', rf.ancho > rf.visible + 2 ? 'failed' : 'passed', { ancho: rf.ancho });
      await page.setViewportSize({ width: 320, height: 256 }); await page.waitForTimeout(500);
      const libre = await page.evaluate(async () => {
        window.scrollTo(0, Math.min(900, document.documentElement.scrollHeight / 2)); await new Promise((ok) => setTimeout(ok, 400));
        const H = innerHeight, cub = new Array(H).fill(0), fijos = [];
        for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e); if (s.position !== 'fixed' && s.position !== 'sticky') continue; const r = e.getBoundingClientRect(); if (r.height < 1 || r.bottom <= 0 || r.top >= H || r.width < innerWidth * 0.5) continue; fijos.push({ xpath: window.__xp(e), html: e.outerHTML.slice(0, 160), alto: Math.round(Math.min(H, r.bottom) - Math.max(0, r.top)) }); for (let y = Math.max(0, Math.floor(r.top)); y < Math.min(H, Math.ceil(r.bottom)); y++) cub[y] = 1; }
        return { libres: cub.filter((v) => !v).length, alto: H, fijos };
      });
      if (libre.libres < libre.alto / 2 && libre.fijos.length) resultados.push(r('barras-fijas-320x256', { veredicto: 'revisar', mensaje: `A 320×256 quedan ${libre.libres} px de ${libre.alto} para el contenido; el resto lo ocupan elementos fijos o sticky.`, elemento: libre.fijos.sort((a, b) => b.alto - a.alto)[0] }));
      ej('barras-fijas-320x256', libre.libres < libre.alto / 2 && libre.fijos.length ? 'warning' : 'passed', { libres: libre.libres });
    } finally { await ctx.close(); }

    // ---- 9. Foco tapado (2.4.11) a 390×844, en una carga nueva
    const m = await abrir(pagina, { width: 390, height: 844 });
    try {
      const tap = await recorrerTab(m.page, 120, true);
      for (const t of tap.tapados) resultados.push(r('foco-tapado', { veredicto: 'revisar', mensaje: `A 390×844, los 5 puntos del elemento quedan tapados por ${t.por}.`, elemento: { xpath: t.xpath, html: t.html } }));
      ej('foco-tapado', !tap.focos.length ? 'inapplicable' : tap.tapados.length ? 'warning' : 'passed', { focos: tap.focos.length });
    } finally { await m.ctx.close(); }

    // ---- 10. Teclado, ampliación del texto y criterios sin regla automática
    let extra = { resultados: [], capturas: [] };
    try { extra = await complementares.analizar({ abrir, pagina, viewport, r, ej, avisos }); } catch (e) { avisos.push('complementares: ' + carregar.curto(e)); }
    resultados.push(...extra.resultados);

    let lectura = null;
    if (leitor) { try { lectura = await lerPagina(pagina); } catch (e) { avisos.push('leitor virtual: ' + carregar.curto(e)); } }

    return { resultados, ejecucion, correctos, xpaths, medidas, ayuda, avisos, lectura, teclado: extra.teclado, escala: extra.escala, navegacion: extra.navegacion, capturas: extra.capturas };
  }

  return { analizar, verificar, cerrar: () => navegador.close() };
}

async function recorrerTab(page, max, conTapados) {
  await page.evaluate(() => { window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); });
  const focos = [], vistos = new Set(), tapados = [];
  let ultimo = null, iguales = 0, trampa = null, pasos = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab'); pasos++;
    await page.waitForTimeout(60);
    const f = await page.evaluate((conTapados) => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const r = e.getBoundingClientRect();
      const o = { marco: e.tagName === 'IFRAME', xpath: window.__xp(e), html: e.outerHTML.slice(0, 300), fecha: e.type === 'date' || e.type === 'time' || e.type === 'datetime-local' };
      if (conTapados && r.width && r.height) {
        const pts = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [r.left + r.width / 2, r.top + r.height / 2]];
        let n = 0, por = '';
        for (const [x, y] of pts) {
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue; // fuera de la pantalla: no es «tapado»
          const t = document.elementFromPoint(x, y);
          if (t && !(t === e || e.contains(t) || t.contains(e) || (e.labels && [...e.labels].some((l) => l.contains(t))))) { n++; por = por || (t.closest('header,footer,dialog,[role=dialog]') || t).tagName.toLowerCase() + '.' + String((t.closest('header,footer,dialog,[role=dialog]') || t).className).split(' ')[0]; }
        }
        o.tapado = n === 5 ? por : null;
      }
      return o;
    }, !!conTapados);
    if (!f) continue;
    // Dentro de um iframe o foco avança, mas o documento principal só vê o iframe: não é uma armadilha
    if (f.xpath === ultimo && !f.marco) { iguales++; if (iguales >= (f.fecha ? 6 : 3)) { trampa = f; break; } } else iguales = 0;
    ultimo = f.xpath;
    if (vistos.has(f.xpath)) { if (focos.length > 3 && f.xpath === focos[0].xpath) break; continue; } // ha dado la vuelta
    vistos.add(f.xpath); focos.push(f);
    if (f.tapado) tapados.push({ ...f, por: f.tapado });
  }
  return { focos, trampa, pasos, tapados };
}

async function indicadorFoco(page, xpath) {
  const caja = await page.evaluate((xp) => {
    const e = document.evaluate(xp, document, null, 9, null).singleNodeValue; if (!e) return null;
    e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
    return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: Math.min(innerWidth - Math.max(0, r.left - 8), r.width + 16), height: Math.min(innerHeight - Math.max(0, r.top - 8), r.height + 16) };
  }, xpath);
  if (!caja || caja.width < 2 || caja.height < 2) return null;
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const sin = await page.screenshot({ clip: caja, animations: 'disabled' });
  const fv = await page.evaluate((xp) => { const e = document.evaluate(xp, document, null, 9, null).singleNodeValue; e.focus({ preventScroll: true }); return e.matches(':focus-visible'); }, xpath);
  const con = await page.screenshot({ clip: caja, animations: 'disabled' });
  if (!fv) return { visible: true, focusVisible: false, inconcluso: true }; // sin :focus-visible no se puede juzgar: no se informa
  const a = PNG.sync.read(sin), b = PNG.sync.read(con);
  let dif = 0; for (let i = 0; i < Math.min(a.data.length, b.data.length); i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) dif++;
  return { visible: dif > 4, focusVisible: fv, pixeles: dif };
}

async function medirContraste(page, xpath) {
  const info = await page.evaluate((xp) => {
    const e = document.evaluate(xp, document, null, 9, null).singleNodeValue; if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
    const s = getComputedStyle(e); const fs = parseFloat(s.fontSize), fw = Number(s.fontWeight) || 400;
    // ¿Imagen, vídeo, canvas o fondo con imagen/degradado debajo del texto?
    const pila = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    let sobre = pila.some((x) => /^(IMG|VIDEO|CANVAS|PICTURE)$/.test(x.tagName) || (x.tagName === 'svg' && x !== e && !e.contains(x)));
    for (let a = e; a && !sobre; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') sobre = true;
      for (const ps of ['::before', '::after']) { const p = getComputedStyle(a, ps); if (p.content !== 'none' && p.backgroundImage && p.backgroundImage !== 'none') sobre = true; }
    }
    return { caja: { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth - Math.max(0, r.left)), height: Math.min(r.height, innerHeight - Math.max(0, r.top)) }, color: s.color, grande: fs >= 24 || (fs >= 18.66 && fw >= 700), sobreImagen: sobre, tamano: fs, peso: fw };
  }, xpath);
  if (!info || info.caja.width < 2 || info.caja.height < 2) return null;
  // Texto oculto (color transparente) para fotografiar solo el fondo real
  await page.evaluate((xp) => { const e = document.evaluate(xp, document, null, 9, null).singleNodeValue; e.dataset.__estilo = e.getAttribute('style') || ''; e.style.setProperty('color', 'transparent', 'important'); e.style.setProperty('text-shadow', 'none', 'important'); e.querySelectorAll('*').forEach((c) => { c.style.setProperty('color', 'transparent', 'important'); c.style.setProperty('text-shadow', 'none', 'important'); }); }, xpath);
  let png;
  try { png = PNG.sync.read(await page.screenshot({ clip: info.caja, animations: 'disabled' })); }
  finally { await page.evaluate((xp) => { const e = document.evaluate(xp, document, null, 9, null).singleNodeValue; e.setAttribute('style', e.dataset.__estilo); delete e.dataset.__estilo; e.querySelectorAll('*').forEach((c) => { c.style.removeProperty('color'); c.style.removeProperty('text-shadow'); }); }, xpath); }
  const L = []; for (let i = 0; i < png.data.length; i += 4) L.push(lum(png.data[i], png.data[i + 1], png.data[i + 2]));
  L.sort((a, b) => a - b);
  const m = info.color.match(/[\d.]+/g).map(Number); const lt = lum(m[0], m[1], m[2]);
  const claro = lt > 0.5; // texto claro: el peor fondo es el más claro
  const p = (q) => L[Math.min(L.length - 1, Math.floor(L.length * q))];
  const minimo = info.grande ? 3 : 4.5;
  return { sobreImagen: info.sobreImagen, colorTexto: info.color, grande: info.grande, minimo, p90: +razon(lt, claro ? p(0.9) : p(0.1)).toFixed(2), mediana: +razon(lt, p(0.5)).toFixed(2), viewport: page.viewportSize() };
}

module.exports = { crear, PW };
