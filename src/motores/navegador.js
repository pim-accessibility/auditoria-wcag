'use strict';
// axe-core y comprobaciones Playwright sobre la misma página: lo que el QualWeb no evalúa
// (1.4.1, 2.5.8, reflow, foco, autenticación, arrastre) y la medición en píxeles del contraste sobre imagen.
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const versiones = require('../versiones');
const { AXE } = require('../mapeo');
const carregar = require('../carregar');
const { limitador } = require('../paralelo');
const localizador = require('../localizador');
const lector = require('./lector');
const complementares = require('./complementares');
const { correrAxe } = require('./axe');
const nomeVisivel = require('./nome-visivel');
const { NOME_DO_CONTEUDO } = require('../decisao');
const { medirContraste, semFoto, comFoto, FONTE_COR } = require('./contraste');
const { medirReflow } = require('./reflow');
const teclado = require('./teclado');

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
  'enlace-sin-nombre-visible': { criterios: ['2.4.4', '4.1.2'], nombre: { es: 'Enlace a la vista sin nombre para el lector de pantalla', pt: 'Ligação à vista sem nome para o leitor de ecrã' } },
  'boton-sin-nombre-visible': { criterios: ['4.1.2'], nombre: { es: 'Botón a la vista sin nombre para el lector de pantalla', pt: 'Botão à vista sem nome para o leitor de ecrã' } },
  'contraste-pixeles': { criterios: ['1.4.3'], nombre: { es: 'Contraste medido en píxeles', pt: 'Contraste medido em píxeis' } }
};

Object.assign(PW, complementares.PWX);

// Disponibles en todas las páginas e iframes: localizador y conversión de colores
const FUENTE = `${localizador.FONTE}\n${FONTE_COR}\n${carregar.FONTE_CALMA}`;

// Tempo máximo de uma etapa: uma página que deixa de responder não pode prender o resto da auditoria
const PRAZO = 300000;
// Idade máxima de uma página aberta e parada (a da verificação, ou a principal à espera do QualWeb): depois disso, pode ter mudado e carrega-se outra
const VALIDADE = 10000;

// «limite» é a função correr do limitador (ver paralelo.js), partilhada por toda a auditoria; sem ela, uma etapa de cada vez
async function crear({ chrome, viewport, leitor = true, limite: correr = limitador(1), prazo = PRAZO }) {
  const navegador = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });

  // Contexto com prazo: ao esgotar-se, fecha-se, o que estiver pendente falha e os avisos dessa página dizem porquê
  const expiradas = new WeakSet();
  async function contexto(pagina, vp, { movimento = false, escala = 1 } = {}) {
    // bypassCSP como no driver do QualWeb: sites com CSP não bloqueiam a injeção do axe
    const ctx = await navegador.newContext({ viewport: vp, deviceScaleFactor: escala, reducedMotion: movimento ? 'no-preference' : 'reduce', bypassCSP: true, serviceWorkers: 'block', ...carregar.opcoesSessao(pagina) });
    let t = null; const parar = () => clearTimeout(t), renovar = () => { parar(); t = setTimeout(() => { expiradas.add(pagina); ctx.close().catch(() => {}); }, prazo); if (t.unref) t.unref(); };
    ctx.on('close', parar); renovar();
    try { await carregar.injetarSessao(ctx, pagina); await ctx.addInitScript(FUENTE); } catch (e) { await ctx.close().catch(() => {}); throw e; }
    return { ctx, renovar, parar };
  }

  // Identidade da carga: endereço, marca deixada no documento e hora. Uma página que se recarrega ou navega sozinha perde a marca
  let marcas = 0;
  const identificar = async (page) => { const marca = ++marcas; await page.evaluate((m) => { window.__documento = m; }, marca); return { url: page.url(), marca, hora: Date.now() }; };
  const mesmoDocumento = async (x) => !x.page.isClosed() && (await x.page.evaluate(() => window.__documento).catch(() => null)) === x.marca;
  const mesmoEndereco = (x) => x.page.url().split('#')[0] === x.url.split('#')[0];

  async function abrir(pagina, vp, comLeitor, op) {
    const c = await contexto(pagina, vp, op);
    try {
      if (comLeitor) await lector.preparar(c.ctx);
      const page = await c.ctx.newPage();
      const limite = await carregar.carregar(page, pagina);
      await page.evaluate(FUENTE);
      return { ...c, page, limite, ...(await identificar(page)) };
    } catch (e) { await c.ctx.close().catch(() => {}); throw e; }
  }

  // Confirma que o endereço devolve o site (e não um erro ou um bloqueio) antes de gastar tempo a analisar.
  // A página fica aberta uns segundos: se a análise começar logo, usa-a em vez de carregar outra igual
  const prontas = new WeakMap();
  async function verificar(pagina) {
    if (pagina.html) return { urlFinal: null };
    return correr(async () => {
      const c = await contexto(pagina, viewport);
      try {
        const page = await c.ctx.newPage(), { limite, ...v } = await carregar.verificar(page, pagina);
        await page.evaluate(FUENTE); c.parar();
        const t = setTimeout(() => { prontas.delete(pagina); c.ctx.close().catch(() => {}); }, VALIDADE); if (t.unref) t.unref();
        prontas.set(pagina, { ...c, page, limite, t, ...(await identificar(page)) });
        return v;
      } catch (e) { await c.ctx.close().catch(() => {}); throw e; }
    });
  }
  const aproveitar = async (pagina) => { const x = prontas.get(pagina); if (!x) return null; prontas.delete(pagina); clearTimeout(x.t); x.renovar(); if (mesmoEndereco(x) && (await mesmoDocumento(x))) return x; await x.ctx.close().catch(() => {}); return null; };

  // Leitor de ecrã virtual, numa carga nova. Uma falha aqui não perde o resto da auditoria.
  async function lerPagina(pagina) {
    const { ctx, page } = await abrir(pagina, viewport, true);
    try { return await lector.ler(page); } finally { await ctx.close(); }
  }

  // «qw»: resultado do QualWeb ou uma Promise dele, para correr ao mesmo tempo. As etapas independentes correm em paralelo, cada uma com um lugar do
  // limitador, e escrevem no seu próprio registo; no fim, os registos juntam-se sempre pela mesma ordem, seja qual for a ordem de chegada
  async function analizar(pagina, qw) {
    const promessaQw = Promise.resolve(qw).then((x) => x || { resultados: [], correctos: [] }).catch((e) => ({ resultados: [], correctos: [], erro: carregar.curto(e) }));
    // avisos: o que falhou (auditoria incompleta). limites: o que se parou de propósito a meio (só afeta o critério respetivo)
    const registro = () => { const c = { resultados: [], ejecucion: [], correctos: [], avisos: [], limites: [] }; c.ej = (regla, resultado, n) => c.ejecucion.push({ pagina: pagina.indice, herramienta: 'playwright', regla: `playwright:${regla}`, act: null, criteriosPropios: PW[regla].criterios, resultado, n: n || {} }); return c; };
    // Todas as cargas da análise passam por aqui: a falta de estabilização regista-se uma vez por página
    let carga = null; const anotarCarga = (x) => { carga = carregar.piorCarga(carga, x.limite); return x; };
    const abrirPagina = async (...a) => anotarCarga(await abrir(...a));
    const r = (regla, extra) => ({ pagina: pagina.indice, herramienta: 'playwright', version: versiones.playwrightTexto, regla: `playwright:${regla}`, codigoRegla: regla, nombreRegla: PW[regla].nombre.es, criteriosPropios: PW[regla].criterios, act: null, ...extra });

    // Cada etapa es independiente: si falla, queda el aviso, no se declara como ejecutada y las demás siguen
    const ORDEN = ['página principal', 'localización QualWeb', 'axe', 'contraste', 'autenticación', 'arrastre', 'ayuda', 'teclado', 'recarga', 'indicador de foco', 'reflow', 'barras fijas', 'foco tapado', 'nome à vista'], registros = {};
    const etapa = async (nombre, fn) => { const c = registros[nombre] = registro(); try { return await fn(c); } catch (e) { c.avisos.push(`${nombre}: ${carregar.curto(e)}`); return null; } };

    // La trampa nunca se confirma sola: el criterio admite otras salidas, como un botón «Cerrar»
    const emitirTrampa = ({ resultados, limites, ej }, t, vista, ya = []) => {
      if (t.truncado) limites.push(`percurso com Tab a ${vista}: ${t.truncado}`);
      if (t.trampa && !ya.some((x) => x.codigoRegla === 'trampa-teclado' && x.elemento.xpath === t.trampa.ciclo[0].xpath)) {
        const c = t.trampa.ciclo;
        resultados.push(r('trampa-teclado', { veredicto: 'revisar', mensaje: `A ${vista}, el foco queda en ${c.length === 1 ? 'un elemento' : `un ciclo de ${c.length} elementos`} y no sale con Tab, Mayús+Tab ni Esc: ${c.slice(0, 8).map((f) => f.rotulo).join(', ')}${c.length > 8 ? '…' : ''}. Comprobar si hay otra salida con el teclado (por ejemplo, un botón «Cerrar») y si se explica.`, elemento: { xpath: c[0].xpath, html: c[0].html } }));
      }
      ej('trampa-teclado', t.trampa || t.truncado ? 'warning' : t.focos.length ? 'passed' : 'inapplicable', { focos: t.focos.length, truncado: !!t.truncado });
    };

    const xpaths = {}, medidas = {}, vacio = { resultados: [], capturas: [] }, comp = registro();
    let viva = null, ctx, page, ayuda = [], percurso = null;
    const usar = (n) => { viva = n; ({ ctx, page } = n); };
    const recargar = async () => { const n = await abrirPagina(pagina, viewport), viejo = ctx; usar(n); await viejo.close().catch(() => {}); return true; };

    // ---- Página principal, primera parte: lo que no necesita al QualWeb. Después suelta el lugar: esperar por el QualWeb con él ocupado podría bloquear a los dos.
    // El plazo cuenta para cada etapa, no para la página entera, y se renueva con el progreso.
    // Cada etapa empieza en la página original. Si al acabar el documento ya es otro (meta refresh, sesión caducada), lo medido no se atribuye a la original:
    // se repite una vez en una carga nueva y, si vuelve a pasar, queda como no verificado. «cambia»: la propia etapa puede cambiar de página
    const paso = async (nombre, fn, { cambia = false, deshacer = () => {} } = {}) => {
      for (let i = 0; i < 2; i++) {
        viva.renovar();
        if (!mesmoEndereco(viva) || !(await mesmoDocumento(viva))) { try { await recargar(); } catch (e) { registros[nombre] = registro(); registros[nombre].avisos.push(`${nombre}: a página original não pôde ser recarregada (${carregar.curto(e)})`); return null; } }
        const v = await etapa(nombre, fn);
        if (cambia || page.isClosed()) return v;
        if (await mesmoDocumento(viva)) { if (!mesmoEndereco(viva)) registros[nombre].limites.push(`${nombre}: a página mudou de endereço sem recarregar durante a verificação`); return v; }
        deshacer();
      }
      registros[nombre] = registro(); registros[nombre].avisos.push(`${nombre}: não verificado, porque a página muda ou recarrega sozinha`); return null;
    };
    const primera = correr(async () => {
      const lista = await aproveitar(pagina); usar(lista ? anotarCarga(lista) : await abrirPagina(pagina, viewport));
      // ---- 2. axe-core (solo etiquetas WCAG A/AA), con los iframes
      await paso('axe', async ({ resultados, ejecucion, correctos, avisos }) => {
        const ax = await correrAxe(page); avisos.push(...ax.avisos);
        // O aviso de cookies foi analisado antes de se fechar: os seus resultados juntam-se aos da página
        const av = pagina.axeAviso; if (av) { avisos.push(...av.avisos); for (const k of ['violaciones', 'incompletos', 'correctos']) for (const x of av[k]) { const y = ax[k].find((z) => z.id === x.id); if (y) y.nodos.push(...x.nodos); else ax[k].push(x); ax.noAplicables = ax.noAplicables.filter((id) => id !== x.id); } }
        // Um elemento «sem nome» que afinal tem texto: estava escondido ou a aparecer quando a regra correu
        const semNome = ax.violaciones.filter((x) => NOME_DO_CONTEUDO.has(`axe:${x.id}`)).flatMap((x) => x.nodos).filter((n) => n.xpath && !n.xpath.includes('>>>'));
        const comTexto = semNome.length ? await page.evaluate((xs) => xs.map((x) => {
          const e = window.__loc(x); if (!e) return null;
          const c = e.cloneNode(true); c.querySelectorAll('script,style,title,desc,[aria-hidden=true],[hidden]').forEach((n) => n.remove()); if (!c.textContent.trim()) return false;
          const q = e.getBoundingClientRect(), mostrado = q.width > 2 && q.height > 2 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
          return !mostrado || [...e.querySelectorAll('*'), e].some((n) => !n.closest('[aria-hidden=true]') && [...n.childNodes].some((k) => k.nodeType === 3 && k.data.trim()) && n.checkVisibility({ visibilityProperty: true }));
        }), semNome.map((n) => n.xpath)).catch(() => []) : [];
        semNome.forEach((n, i) => { if (typeof comTexto[i] === 'boolean') n.conTexto = comTexto[i]; });
        const axeBase = (id) => ({ pagina: pagina.indice, herramienta: 'axe', version: versiones.axeTexto, regla: `axe:${id}`, codigoRegla: id, nombreRegla: id, act: (AXE[id] && AXE[id].act[0]) || null, criteriosPropios: (AXE[id] && AXE[id].criterios) || [] });
        for (const [lista, v] of [[ax.violaciones, 'fallo'], [ax.incompletos, 'revisar']]) for (const x of lista) {
          for (const n of x.nodos) resultados.push({ ...axeBase(x.id), veredicto: v, impacto: x.impacto, mensaje: n.mensaje, datos: n.datos, ...(n.conTexto === undefined ? {} : { conTexto: n.conTexto }), elemento: { selector: n.selector, html: n.html, xpath: n.xpath } });
        }
        const todas = new Set([...ax.violaciones, ...ax.incompletos, ...ax.correctos].map((x) => x.id));
        for (const id of todas) {
          const nf = (ax.violaciones.find((x) => x.id === id) || { nodos: [] }).nodos.length, nr = (ax.incompletos.find((x) => x.id === id) || { nodos: [] }).nodos.length, nc = (ax.correctos.find((x) => x.id === id) || { nodos: [] }).nodos.length;
          ejecucion.push({ pagina: pagina.indice, herramienta: 'axe', regla: `axe:${id}`, act: (AXE[id] && AXE[id].act[0]) || null, criteriosPropios: (AXE[id] && AXE[id].criterios) || [], resultado: nf ? 'failed' : nr ? 'warning' : 'passed', n: { fallo: nf, revisar: nr, correcto: nc } });
        }
        for (const id of ax.noAplicables) ejecucion.push({ pagina: pagina.indice, herramienta: 'axe', regla: `axe:${id}`, act: (AXE[id] && AXE[id].act[0]) || null, criteriosPropios: (AXE[id] && AXE[id].criterios) || [], resultado: 'inapplicable', n: {} });
        for (const x of ax.correctos) for (const n of x.nodos) if (n.xpath) correctos.push({ ...axeBase(x.id), elemento: { xpath: n.xpath } });
      });

      // ---- 5. Candidatos de arrastre (2.5.7), por los listeners registrados (CDP)
      await paso('arrastre', async ({ resultados, ej }) => {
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
      });

      // ---- 6. Ayuda (3.2.6): secuencia de mecanismos de ayuda en cabecera y pie, para comparar entre páginas
      ayuda = (await paso('ayuda', () => page.evaluate(() => {
        const re = /ayuda|contacto|preguntas frecuentes|faq|help|contact|ajuda|contactos|perguntas frequentes|^tel:|^mailto:|chat/i;
        return [...document.querySelectorAll('a[href],button')].filter((e) => e.getClientRects().length && (e.closest('header,footer,[role=banner],[role=contentinfo]')))
          .map((e) => ({ t: (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '), h: e.getAttribute('href') || '', z: e.closest('header,[role=banner]') ? 'cabecera' : 'pie' }))
          .filter((x) => re.test(x.t) || re.test(x.h)).map((x) => `${x.z}: ${x.t || x.h}`);
      }))) || [];
      viva.parar();
    });

    // ---- Segunda parte, en la misma página y por orden: cada etapa puede alterar lo que ve la siguiente
    const segunda = (rq) => correr(async () => {
      try {
      // Esperó por el QualWeb o por un lugar: si ya no es la misma página o es demasiado antigua, se carga otra
      viva.renovar(); if (Date.now() - viva.hora > VALIDADE || !mesmoEndereco(viva) || !(await mesmoDocumento(viva))) await etapa('página principal', recargar);
      // ---- 1. Localizar los elementos del QualWeb, también en iframes y shadow DOM
      const todosQw = [...rq.resultados, ...(rq.correctos || [])], olvidar = (o) => { for (const k in o) delete o[k]; };
      await paso('localización QualWeb', async () => Object.assign(xpaths, await localizador.deQualweb(page, todosQw)), { deshacer: () => { olvidar(xpaths); for (const q of todosQw) q.elemento.xpath = null; } });

      // ---- 3. Contraste: ¿hay imagen debajo? y medición en píxeles
      await paso('contraste', async ({ resultados, avisos, limites, ej }) => {
        const aMedir = new Map();
        for (const x of [...rq.resultados, ...registros.axe.resultados])
          if (REGLAS_CONTRASTE.has(x.regla) && x.elemento.xpath && x.elemento.xpath.startsWith('/')) aMedir.set(x.elemento.xpath, true);
        const emGrupo = async (l) => { const m = await semFoto(page, l, viva.renovar); for (const [k, v] of await comFoto(page, l.filter((x) => !m.has(x)), viva.renovar)) m.set(k, v); return m; };
        if (pagina.axeAviso) Object.assign(medidas, pagina.axeAviso.medidas);
        let erros = 0, feitas = await emGrupo([...aMedir.keys()]); const medir = async (xp) => { viva.renovar(); return feitas.has(xp) ? feitas.get(xp) : medirContraste(page, xp).catch(() => { erros++; return null; }); }; // un elemento que falla no impide medir los demás
        for (const xp of aMedir.keys()) { const m = await medir(xp); if (m) medidas[xp] = m; }
        // Texto sobre imagen que ninguna regla marcó (el QualWeb puede darlo por correcto sin ver la imagen)
        const MAX_CANDIDATOS = 200;
        const candidatos = await page.evaluate(({ ya, MAX }) => {
          const out = [];
          const tieneTexto = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
          for (const e of document.querySelectorAll('body *')) {
            if (out.length > MAX) break;
            if (!tieneTexto(e) || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE)$/.test(e.tagName) || e.closest(':disabled,[aria-disabled=true]')) continue;
            const r = e.getBoundingClientRect();
            // También cuenta la opacidad de los antepasados: las diapositivas ocultas de un carrusel no son texto visible
            if (r.width < 2 || r.height < 2 || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
            const xp = window.__xp(e); if (ya.includes(xp)) continue;
            let sobre = false;
            for (let a = e; a && !sobre; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.backgroundImage !== 'none') sobre = true; for (const ps of ['::before', '::after']) { const p = getComputedStyle(a, ps); if (p.content !== 'none' && p.backgroundImage !== 'none') sobre = true; } if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent' && !sobre) break; }
            if (!sobre) { const pr = e.parentElement; if (pr && [...pr.parentElement ? pr.parentElement.querySelectorAll('img,video,canvas,picture') : []].some((m) => { const q = m.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; })) sobre = true; }
            if (sobre) out.push(xp);
          }
          return out;
        }, { ya: [...aMedir.keys()], MAX: MAX_CANDIDATOS });
        const truncado = candidatos.length > MAX_CANDIDATOS; if (truncado) { candidatos.pop(); limites.push(`contraste: só foram medidos os primeiros ${MAX_CANDIDATOS} textos sobre imagem`); }
        let bajoMinimo = 0, inconclusos = 0;
        feitas = await emGrupo(candidatos);
        for (const xp of candidatos) {
          const m = await medir(xp); if (!m || !m.sobreImagen) continue;
          medidas[xp] = m;
          if (!m.inconclusa && (m.zona === 'texto' ? m.minima : m.p90) >= m.minimo) continue;
          const mixto = !m.inconclusa && m.p90 >= m.minimo; // solo una parte pequeña del fondo no llega: lo decide una persona
          if (m.inconclusa || mixto) inconclusos++; else bajoMinimo++;
          const el = await localizador.manipular(page, xp), h = el ? await el.evaluate((e) => e.outerHTML.slice(0, 300)) : '';
          resultados.push(r('contraste-pixeles', { veredicto: m.inconclusa || mixto ? 'revisar' : 'fallo', mensaje: mixto ? `Texto sobre imagen: casi todo el fondo llega al mínimo (${m.minimo}:1), pero debajo de las letras hay puntos con ${m.minima}:1.` : m.inconclusa ? `Texto sobre imagen sin resultado de las reglas y sin medición fiable (${m.motivo}).` : `Texto sobre imagen sin resultado de las reglas: ${m.p90}:1 en el percentil 90 del fondo (mínimo ${m.minimo}:1).`, elemento: { xpath: xp, html: h } }));
        }
        if (erros) avisos.push(`contraste: ${erros} elementos não puderam ser medidos`);
        ej('contraste-pixeles', !aMedir.size && !candidatos.length ? 'inapplicable' : bajoMinimo ? 'failed' : inconclusos || truncado || erros || [...aMedir.keys()].some((x) => !medidas[x] || medidas[x].inconclusa) ? 'warning' : 'passed', { medidos: aMedir.size + candidatos.length, bajoMinimo, inconclusos, truncado: truncado || !!erros });
      }, { deshacer: () => olvidar(medidas) });

      // ---- 7. Teclado a 1366: un solo recorrido para la trampa, el indicador de foco y las comprobaciones complementarias (orden, foco retirado o invisible…)
      const recorrido = await paso('teclado', async (c) => {
        await page.evaluate(complementares.UTIL);
        const t = await recorrerTab(page, { medir: complementares.MEDIR, url: viva.url, progreso: viva.renovar });
        emitirTrampa(c, t, `${viewport.width}×${viewport.height}`);
        return t;
      }, { cambia: true });
      // El foco cambió la dirección o el recorrido usó Esc: las comprobaciones siguientes necesitan la página original
      let original = !!page && !page.isClosed();
      if (!recorrido || recorrido.cambio || recorrido.alterou) original = !!(await etapa('recarga', async () => { await recargar(); await page.evaluate(complementares.UTIL); return true; }));
      if (!original) registros.recarga.avisos.push('indicador de foco, reflow, barras fixas e autenticação: não verificados, porque a página original não pôde ser recarregada');
      // Los destinos de los enlaces para saltar se miran antes de que el indicador mueva el foco
      if (recorrido) { try { if (!original) throw new Error('a página original não pôde ser recarregada'); percurso = { p: recorrido, saltos: await complementares.verSaltos(page, recorrido.pasos) }; } catch (erro) { percurso = { p: recorrido, erro }; } }
      if (original && recorrido) await paso('indicador de foco', async ({ resultados, limites, ej }) => {
        const MAX_FOCOS = 150; let sinIndicador = 0, comprobados = 0, sinJuzgar = 0;
        await page.keyboard.press('Shift'); // tras una recarga, el navegador vuelve a saber que se usa el teclado (:focus-visible)
        if (recorrido.focos.length > MAX_FOCOS) limites.push(`indicador de foco: só foram verificados os primeiros ${MAX_FOCOS} elementos de ${recorrido.focos.length}`);
        for (const f of recorrido.focos.slice(0, MAX_FOCOS)) {
          viva.renovar();
          const v = await indicadorFoco(page, f.xpath, f.retirado);
          if (v === null || v.inconcluso) { if (!f.retirado) sinJuzgar++; continue; } comprobados++;
          if (!v.visible) { sinIndicador++; resultados.push(r('foco-sin-indicador', { veredicto: v.probado ? 'fallo' : 'revisar', mensaje: v.probado ? 'Al recibir el foco con el teclado no cambia ningún píxel de la pantalla.' : 'No cambia ningún píxel alrededor del elemento al recibir el foco.', elemento: { xpath: f.xpath, html: f.html } })); }
        }
        if (sinJuzgar) limites.push(`indicador de foco: ${sinJuzgar} elementos não puderam ser avaliados (escondidos ou sem receber o foco)`);
        const truncado = !!recorrido.truncado || recorrido.focos.length > MAX_FOCOS || sinJuzgar > 0;
        ej('foco-sin-indicador', resultados.some((x) => x.veredicto === 'fallo') ? 'failed' : sinIndicador || truncado ? 'warning' : comprobados ? 'passed' : 'inapplicable', { comprobados, truncado });
      });

      // ---- 8. Reflow a 320 px y espacio libre a 320×256
      if (original) await paso('reflow', async ({ resultados, limites, ej }) => {
        await carregar.mudarVista(page, { width: 320, height: 640 }, 700);
        const rf = await medirReflow(page);
        const ancho = `Ancho del documento ${rf.ancho} px en un viewport de ${rf.visible} px`;
        for (const e of rf.fallos) resultados.push(r('reflow-320', { ...(rf.perdida ? { veredicto: 'fallo', perdida: true } : { veredicto: 'revisar', sinPerdida: true }), mensaje: `${ancho}${e.derecha ? `; el elemento acaba en ${e.derecha} px` : ''}.${rf.perdida ? '' : ' No se encontró texto, imagen ni control cortado.'}`, elemento: { xpath: e.xpath, html: e.html } }));
        for (const e of rf.excepciones) resultados.push(r('reflow-320', { veredicto: 'revisar', mensaje: `${ancho}; el elemento (${e.tag}) acaba en ${e.derecha} px. Las tablas de datos, mapas, diagramas, imágenes, vídeos y otros contenidos que necesitan dos dimensiones pueden tener excepción: comprobar si es el caso y si basta con que se desplace el propio elemento.`, elemento: { xpath: e.xpath, html: e.html } }));
        // Escondido de verdad (recortado a 1 px o fuera de la pantalla a propósito), no solo por el nombre de la clase
        const escondido = (xp) => page.evaluate((x) => { const n = window.__loc(x); if (!n) return false; for (let a = n, i = 0; a && i < 3; a = a.parentElement, i++) { const s = getComputedStyle(a), b = a.getBoundingClientRect(); if (/hidden|clip/.test(s.overflow) && (b.width <= 2 || b.height <= 2)) return true; if (/^rect\((0|1)(px)?,? (0|1)(px)?,? (0|1)(px)?,? (0|1)(px)?\)$/.test(s.clip) || /^inset\((50|100)%/.test(s.clipPath)) return true; } return false; }, xp).catch(() => false);
        for (const e of rf.cortados) resultados.push(r('reflow-320', { veredicto: 'revisar', escondido: await escondido(e.xpath), mensaje: `La página no se desplaza en horizontal y este contenido queda ${e.fuera ? 'totalmente fuera de la pantalla' : 'cortado'} a ${rf.visible} px: va de ${e.izquierda} a ${e.derecha} px. Comprobar si se pierde información o si hay otra forma de llegar a ella.`, elemento: { xpath: e.xpath, html: e.html } }));
        for (const [n, total, o] of [[rf.fallos.length, rf.totalFallos, 'elementos que alargam a página'], [rf.excepciones.length, rf.totalExcepciones, 'conteúdos com possível exceção']]) if (total > n) limites.push(`reflow: só se listam os primeiros ${n} de ${total} ${o}`);
        const truncado = rf.totalCortados > rf.cortados.length; if (truncado) limites.push(`reflow: só se listam os primeiros ${rf.cortados.length} de ${rf.totalCortados} conteúdos cortados`);
        ej('reflow-320', rf.fallos.length && rf.perdida ? 'failed' : rf.fallos.length || rf.excepciones.length || rf.cortados.length ? 'warning' : 'passed', { ancho: rf.ancho, desplaza: rf.desplaza, truncado });
      });
      if (original) await paso('barras fijas', async ({ resultados, ej }) => {
      await carregar.mudarVista(page, { width: 320, height: 256 }, 500);
      await page.evaluate(() => window.scrollTo({ top: Math.min(900, (document.scrollingElement || document.documentElement).scrollHeight / 2), behavior: 'instant' })); await carregar.assentar(page, 400);
      const libre = await page.evaluate(() => {
        const H = innerHeight, cub = new Array(H).fill(0), fijos = [];
        for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e); if (s.position !== 'fixed' && s.position !== 'sticky') continue; const r = e.getBoundingClientRect(); if (r.height < 1 || r.bottom <= 0 || r.top >= H || r.right <= 1 || r.left >= innerWidth - 1 || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || r.width < innerWidth * 0.5) continue; fijos.push({ xpath: window.__xp(e), html: e.outerHTML.slice(0, 160), alto: Math.round(Math.min(H, r.bottom) - Math.max(0, r.top)) }); for (let y = Math.max(0, Math.floor(r.top)); y < Math.min(H, Math.ceil(r.bottom)); y++) cub[y] = 1; }
        return { libres: cub.filter((v) => !v).length, alto: H, fijos };
      });
      if (libre.libres < libre.alto / 2 && libre.fijos.length) resultados.push(r('barras-fijas-320x256', { veredicto: 'revisar', mensaje: `A 320×256 quedan ${libre.libres} px de ${libre.alto} para el contenido; el resto lo ocupan elementos fijos o sticky.`, elemento: libre.fijos.sort((a, b) => b.alto - a.alto)[0] }));
      ej('barras-fijas-320x256', libre.libres < libre.alto / 2 && libre.fijos.length ? 'warning' : 'passed', { libres: libre.libres });
      });

      // ---- 4. Autenticación (3.3.8), al final: pegar un valor de prueba puede cambiar la página que miden las demás
      if (original) await paso('autenticación', async ({ resultados, ej }) => {
        await carregar.mudarVista(page, viewport, 500);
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
            if (!c.pegar) { fallos++; resultados.push(r('pegar-bloqueado', { veredicto: 'revisar', mensaje: 'El evento paste se cancela (preventDefault). Comprobar si hay otra forma de identificarse sin memorizar ni transcribir (gestor de contraseñas, enlace, passkey).', elemento: { xpath: c.xpath, html: c.html } })); }
            if (c.tipo === 'password' && !c.autocomplete) resultados.push(r('autenticacion-sin-autocompletar', { veredicto: 'revisar', mensaje: 'Campo de contraseña sin atributo autocomplete.', elemento: { xpath: c.xpath, html: c.html } }));
          }
          for (const c of aut.captcha) resultados.push(r('captcha', { veredicto: 'revisar', mensaje: 'Iframe de CAPTCHA: comprobar que hay una alternativa sin prueba cognitiva.', elemento: c }));
          ej('pegar-bloqueado', fallos ? 'warning' : 'passed', { campos: aut.campos.length });
        }
      });
      } finally { await ctx.close().catch(() => {}); }
    });

    // ---- 9. Foco tapado (2.4.11) a 390×844, en una carga nueva
    const tapado = correr(() => etapa('foco tapado', async () => {
      const m = await abrirPagina(pagina, { width: 390, height: 844 });
      try { return await recorrerTab(m.page, { conTapados: true, url: m.url, progreso: m.renovar }); } finally { await m.ctx.close(); }
    }));

    // ---- 9b. Nome das ligações e botões que só mostram o texto ou só aparecem ao deslocar a página, numa carga nova
    const aVista = correr(() => etapa('nome à vista', async ({ resultados, limites, ej }) => {
      const m = await abrirPagina(pagina, viewport);
      try {
        const x = await nomeVisivel.medir(m.ctx, m.page);
        if (!mesmoEndereco(m) || !(await mesmoDocumento(m))) throw new Error('a página mudou durante a verificação');
        for (const [regla, act, l] of [['enlace-sin-nombre-visible', 'c487ae', x.sem.filter((e) => !e.boton)], ['boton-sin-nombre-visible', '97a4e1', x.sem.filter((e) => e.boton)]]) {
          const dudas = x.duvida.filter((e) => e.boton === (regla === 'boton-sin-nombre-visible'));
          for (const e of dudas) resultados.push(r(regla, { act, veredicto: 'revisar', mensaje: `Con el elemento a la vista, su texto sigue oculto y el nombre es solo un símbolo («${e.nome}»).`, elemento: { xpath: e.xpath, html: e.html } }));
          for (const e of l) resultados.push(r(regla, { act, veredicto: 'fallo', mensaje: e.proprio ? 'Con el elemento a la vista, su texto sigue oculto y el navegador no le da ningún nombre.' : 'El elemento aparece al bajar la página, no tiene texto y el navegador no le da ningún nombre.', elemento: { xpath: e.xpath, html: e.html } }));
          ej(regla, l.length ? 'failed' : dudas.length || x.truncado ? 'warning' : x.vistos ? 'passed' : 'inapplicable', { comprobados: x.vistos, ...(x.truncado ? { truncado: true } : {}) });
        }
        if (x.truncado) limites.push(x.truncado === 'elementos' ? `nome à vista: só foram verificados os primeiros ${x.vistos} elementos que aparecem ao deslocar` : `nome à vista: a página continua depois dos primeiros ${x.passos} ecrãs percorridos`);
        return x;
      } finally { await m.ctx.close().catch(() => {}); }
    }));

    // La segunda parte pide su lugar antes que las etapas que nadie espera: es la más larga
    const principal = primera.then(() => promessaQw).then(segunda);
    const naFila = primera.catch(() => {}).then(() => promessaQw).then(() => {});

    // ---- 10. Teclado (con el recorrido ya hecho), ampliación del texto y criterios sin regla automática
    const complementos = complementares.analizar({ abrir: abrirPagina, pagina, viewport, r, ej: comp.ej, avisos: comp.avisos, limites: comp.limites, correr, recorrido: principal.then(() => percurso), depois: naFila });
    const lecturaVirtual = leitor ? naFila.then(() => correr(() => lerPagina(pagina))) : Promise.resolve(null);

    // Una etapa que falla o no responde no impide las demás; si la página principal no cargó, no hay análisis
    const [p, t, x, l, nv] = await Promise.allSettled([principal, tapado, complementos, lecturaVirtual, aVista]);
    if (p.status === 'rejected') throw p.reason;
    const rq = await promessaQw, extra = x.value || vacio, lectura = l.value || null, f = registros['foco tapado'], tap = t.value;
    if (rq.erro) comp.avisos.unshift(`QualWeb: ${rq.erro}`);
    if (tap) {
      for (const e of tap.tapados) f.resultados.push(r('foco-tapado', { veredicto: 'revisar', mensaje: `A 390×844, los 5 puntos del elemento quedan tapados por ${e.por}.`, elemento: { xpath: e.xpath, html: e.html } }));
      f.ej('foco-tapado', tap.tapados.length || tap.truncado ? 'warning' : tap.focos.length ? 'passed' : 'inapplicable', { focos: tap.focos.length, truncado: !!tap.truncado });
      emitirTrampa(f, tap, '390×844', registros.teclado ? registros.teclado.resultados : []);
    }
    // O que as regras deram como «sem nome» e afinal se conseguiu medir com o elemento à vista
    const nomes = (nv.value && nv.value.nomes) || new Map();
    for (const q of [...rq.resultados, ...((registros.axe && registros.axe.resultados) || [])]) { const xp = q.elemento.xpath || xpaths[q.elemento.selector]; const n = xp && nomes.get(xp); if (n && NOME_DO_CONTEUDO.has(q.regla) && q.veredicto === 'fallo' && nomeVisivel.mesmo(q.elemento.html, n.html)) q.nomeVisivel = n.nome; }
    if (x.status === 'rejected') comp.avisos.push(`complementares: ${carregar.curto(x.reason)}`);
    if (l.status === 'rejected') comp.avisos.push(`leitor virtual: ${carregar.curto(l.reason)}`);
    comp.resultados.push(...extra.resultados);

    const partes = [...ORDEN.map((n) => registros[n]).filter(Boolean), comp], juntar = (k) => partes.flatMap((c) => c[k]);
    const avisos = juntar('avisos').map((a) => (expiradas.has(pagina) ? a.replace(/Target page, context or browser has been closed/, `etapa interrompida, sem resposta em ${prazo / 1000} s`) : a));
    // Um só aviso de carga por página. O de não ter acabado de carregar vale mais do que o de não ter estabilizado
    const doQw = (rq.limites || []).filter((y) => !(carga && carregar.NAO_CARREGOU.test(carga) && y.startsWith('carga:'))), limites = [...doQw, ...juntar('limites')]; if (carga && !limites.some((y) => y.startsWith('carga:'))) limites.splice(doQw.length, 0, carga);
    return { resultados: juntar('resultados'), ejecucion: juntar('ejecucion'), correctos: juntar('correctos'), xpaths, medidas, ayuda, avisos, limites, lectura, teclado: extra.teclado, escala: extra.escala, navegacion: extra.navegacion, lengua: extra.lengua || null, capturas: extra.capturas };
  }

  return { navegador, abrir, analizar, verificar, cerrar: () => navegador.close() };
}

async function recorrerTab(page, { max = 300, conTapados = false, medir = null, ...resto } = {}) {
  const p = await teclado.percorrer(page, { ...resto, max, medir: conTapados ? `(e) => ({ tapado: (${teclado.tapado})(e) })` : medir });
  return { ...p, focos: p.pasos, tapados: p.pasos.filter((f) => f.tapado).map((f) => ({ ...f, por: f.tapado })) };
}

async function indicadorFoco(page, xpath, retirado = false) {
  const el = await localizador.manipular(page, xpath); if (!el) return null;
  try {
    await el.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const b = await el.boundingBox(), vp = page.viewportSize(); if (!b || !b.width || !b.height) return null;
    const x = Math.max(0, b.x - 8), y = Math.max(0, b.y - 8), caja = { x, y, width: Math.min(vp.width - x, b.width + 16), height: Math.min(vp.height - y, b.height + 16) };
    if (caja.width < 2 || caja.height < 2) return null;
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    const sin = await page.screenshot({ clip: caja, animations: 'disabled' }), todoSin = await page.screenshot({ animations: 'disabled' });
    const fv = await el.evaluate((e) => { e.focus({ preventScroll: true }); return e.matches(':focus-visible'); });
    if (retirado) await carregar.assentar(page, 60); // la página lo retira con algo de retraso: la foto no puede depender de quién llega antes
    const con = await page.screenshot({ clip: caja, animations: 'disabled' });
    if (!fv) return { visible: true, focusVisible: false, inconcluso: true }; // sin :focus-visible, o si no puede recibir el foco, no se puede juzgar
    const a = PNG.sync.read(sin), c = PNG.sync.read(con);
    let dif = 0; for (let i = 0; i < Math.min(a.data.length, c.data.length); i += 4) if (Math.abs(a.data[i] - c.data[i]) + Math.abs(a.data[i + 1] - c.data[i + 1]) + Math.abs(a.data[i + 2] - c.data[i + 2]) > 30) dif++;
    if (dif > 4) return { visible: true, focusVisible: fv, pixeles: dif };
    // Num campo de texto o cursor intermitente já indica o foco, e as capturas não o mostram. Tapado por outro elemento, não se pode julgar
    const caso = await el.evaluate((e, f) => ({ cursor: e.matches('input:not([type]),input[type=text],input[type=search],input[type=email],input[type=url],input[type=tel],input[type=password],input[type=number],textarea,[contenteditable=""],[contenteditable=true]') && getComputedStyle(e).caretColor !== 'rgba(0, 0, 0, 0)', tapado: !!(0, eval)(`(${f})`)(e) }), teclado.tapado.toString());
    if (caso.cursor) return { visible: true, focusVisible: fv, cursor: true };
    if (caso.tapado) return { visible: true, focusVisible: fv, inconcluso: true };
    // Prova: nem um píxel muda em todo o ecrã. Se algo mudar noutro sítio, o indicador pode estar aí
    return { visible: false, focusVisible: fv, pixeles: dif, probado: dif === 0 && todoSin.equals(await page.screenshot({ animations: 'disabled' })) };
  } finally { await el.dispose().catch(() => {}); }
}

module.exports = { crear, PW, FUENTE, recorrerTab, indicadorFoco };
