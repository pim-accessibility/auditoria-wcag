'use strict';
// Verificações complementares para os critérios que o QualWeb e o axe não avaliam: teclado, texto a 200 %, espaçamento,
// conteúdo em hover, multimédia, animações, gestos, ordem e identificação.
// Nenhuma confirma um erro sozinha: assinalam o que o auditor tem de ver («a validar») ou registam que não há conteúdo aplicável.
// Não envia formulários nem carrega em botões: só usa Tab, Esc e o ponteiro por cima, para não alterar nada no site.
const def = (criterios, es, pt) => ({ criterios, nombre: { es, pt } });
const PWX = {
  'solo-raton': def(['2.1.1'], 'Elemento con acción de ratón sin acceso por teclado', 'Elemento com ação de rato sem acesso por teclado'),
  'atajo-global': def(['2.1.4'], 'La página escucha el teclado de forma global', 'A página escuta o teclado de forma global'),
  'orden-foco': def(['2.4.3'], 'Orden del foco que retrocede o tabindex positivo', 'Ordem do foco que recua ou tabindex positivo'),
  'foco-invisible': def(['2.4.7'], 'El foco llega a un elemento que no se ve', 'O foco chega a um elemento que não se vê'),
  'foco-retirado': def(['2.1.1', '2.4.7', '3.2.1'], 'La página retira el foco al recibirlo', 'A página retira o foco ao recebê-lo'),
  'cambio-al-foco': def(['3.2.1'], 'Recibir el foco cambia de página o abre una ventana', 'Receber o foco muda de página ou abre uma janela'),
  'saltar-contenido': def(['2.4.1'], 'Enlace para saltar que no lleva a ningún destino', 'Ligação para saltar que não leva a nenhum destino'),
  'hover-foco': def(['1.4.13'], 'Contenido que aparece al pasar el puntero', 'Conteúdo que aparece ao passar o ponteiro'),
  'zoom-200': def(['1.4.4'], 'Texto recortado con zoom al 200 %', 'Texto cortado com zoom a 200 %'),
  'texto-200': def(['1.4.4'], 'Texto recortado al ampliar solo el texto al 200 %', 'Texto cortado ao ampliar só o texto a 200 %'),
  'espaciado-texto': def(['1.4.12'], 'Texto recortado con el espaciado de 1.4.12', 'Texto cortado com o espaçamento de 1.4.12'),
  'contraste-control': def(['1.4.11'], 'Límite de campo con contraste inferior a 3:1', 'Limite de campo com contraste inferior a 3:1'),
  'video-grabado': def(['1.2.2', '1.2.3', '1.2.5'], 'Vídeo: comprobar subtítulos y audiodescripción', 'Vídeo: verificar legendas e audiodescrição'),
  'solo-audio-video': def(['1.2.1'], 'Audio o vídeo: comprobar la alternativa', 'Áudio ou vídeo: verificar a alternativa'),
  'directo': def(['1.2.4'], 'Contenido multimedia: comprobar si hay directo', 'Conteúdo multimédia: verificar se há direto'),
  'audio-automatico': def(['1.4.2'], 'Audio o vídeo con reproducción automática y sonido', 'Áudio ou vídeo com reprodução automática e som'),
  'orden-visual': def(['1.3.2'], 'El orden visual cambia respecto al del código', 'A ordem visual muda em relação à do código'),
  'referencia-sensorial': def(['1.3.3'], 'Instrucción basada en posición, forma o color', 'Instrução baseada em posição, forma ou cor'),
  'imagen-texto': def(['1.4.5'], 'Imágenes: comprobar si contienen texto', 'Imagens: verificar se contêm texto'),
  'movimiento': def(['2.2.2'], 'Animación continua', 'Animação contínua'),
  'destellos': def(['2.3.1'], 'Contenido en movimiento: comprobar destellos', 'Conteúdo em movimento: verificar flashes'),
  'gesto': def(['2.5.1'], 'Elemento que escucha gestos', 'Elemento que escuta gestos'),
  'accion-al-pulsar': def(['2.5.2'], 'Elemento que actúa al pulsar, sin evento click', 'Elemento que atua ao premir, sem evento click'),
  'movimiento-dispositivo': def(['2.5.4'], 'La página escucha el movimiento del dispositivo', 'A página escuta o movimento do dispositivo'),
  'varias-formas': def(['2.4.5'], 'Menos de dos formas de llegar a las páginas', 'Menos de duas formas de chegar às páginas'),
  'encabezado-generico': def(['2.4.6'], 'Encabezado o etiqueta poco descriptivos', 'Cabeçalho ou etiqueta pouco descritivos'),
  'formulario': def(['3.3.1', '3.3.3', '3.3.4', '3.3.7'], 'Formulario: requiere un recorrido manual', 'Formulário: exige um percurso manual'),
  'mensajes-estado': def(['4.1.3'], 'Mensajes de estado: requiere un recorrido manual', 'Mensagens de estado: exige um percurso manual'),
  'navegacion-coherente': def(['3.2.3'], 'Orden de la navegación entre páginas', 'Ordem da navegação entre páginas'),
  'identificacion-coherente': def(['3.2.4'], 'Mismo destino con nombres distintos entre páginas', 'Mesmo destino com nomes diferentes entre páginas'),
  'ayuda-coherente': def(['3.2.6'], 'Orden de la ayuda entre páginas', 'Ordem da ajuda entre páginas')
};

// Funções partilhadas, disponíveis em todas as páginas analisadas
const UTIL = `window.__u = {
  html: (e, n) => e.outerHTML.slice(0, n || 300),
  el: (e) => ({ xpath: window.__xp(e), html: e.outerHTML.slice(0, 300) }),
  visible: (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; },
  foco: 'a[href],button,input:not([type=hidden]),select,textarea,summary,iframe,audio[controls],video[controls],[contenteditable=""],[contenteditable=true],[tabindex]',
  nombre: (e) => { const t = (x) => (x || '').replace(/\\s+/g, ' ').trim(); const l = e.getAttribute('aria-labelledby'); return (l && t(l.split(/\\s+/).map((i) => (document.getElementById(i) || {}).textContent || '').join(' '))) || t(e.getAttribute('aria-label')) || (e.labels && t([...e.labels].map((x) => x.textContent).join(' '))) || (/^(INPUT)$/.test(e.tagName) && /^(submit|button|reset)$/.test(e.type) ? t(e.value) : '') || t(e.textContent) || t([...e.querySelectorAll('img[alt],svg title')].map((x) => x.getAttribute('alt') || x.textContent).join(' ')) || t(e.getAttribute('alt')) || t(e.getAttribute('title')) || t(e.getAttribute('placeholder')); },
  papel: (e) => e.getAttribute('role') || ({ A: 'link', BUTTON: 'button', SELECT: 'select', TEXTAREA: 'textarea', SUMMARY: 'summary', IFRAME: 'iframe' })[e.tagName] || (e.tagName === 'INPUT' ? 'input ' + e.type : e.tagName.toLowerCase()),
  // Textos cortados por um contentor sem deslocamento
  cortados: () => { const out = {}; const w = document.createTreeWalker(document.body, 4); let n, c = 0;
    while ((n = w.nextNode()) && c < 6000) { if (!n.textContent.trim()) continue; const e = n.parentElement; if (/^(SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE|TEXTAREA)$/.test(e.tagName) || !window.__u.visible(e)) continue; c++;
      const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      for (let a = e; a && a !== document.body && a !== document.documentElement; a = a.parentElement) { const s = getComputedStyle(a); const ox = /hidden|clip/.test(s.overflowX), oy = /hidden|clip/.test(s.overflowY); if (/auto|scroll/.test(s.overflowX + s.overflowY)) break; if (!ox && !oy) { if (s.position === 'fixed') break; continue; }
        const b = a.getBoundingClientRect(); if (b.width < 4 || b.height < 4) break;
        const x = ox ? Math.max(r.right - b.right, b.left - r.left) : 0, y = oy ? Math.max(r.bottom - b.bottom, b.top - r.top) : 0;
        if (x > 3 || y > 4) { if (x < r.width && y < r.height) out[window.__xp(e)] = { html: e.outerHTML.slice(0, 300), x: Math.round(x), y: Math.round(y) }; break; } } }
    return out; }
};`;

async function oyentes(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  const de = async (expr, prof) => { const o = await cdp.send('Runtime.evaluate', { expression: expr }); return (await cdp.send('DOMDebugger.getEventListeners', { objectId: o.result.objectId, ...(prof ? { depth: -1, pierce: true } : {}) })).listeners; };
  const globales = new Set((await de('window')).map((l) => l.type));
  const nodos = new Map();
  for (const l of await de('document', true)) { if (!l.backendNodeId) { globales.add(l.type); continue; } if (!nodos.has(l.backendNodeId)) nodos.set(l.backendNodeId, new Set()); nodos.get(l.backendNodeId).add(l.type); }
  const out = [];
  for (const [id, tipos] of [...nodos].slice(0, 1500)) {
    try {
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: id });
      const d = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: `function () { if (this.nodeType === 9) return { global: true }; if (this.nodeType !== 1) return null; if (this === document.body || this === document.documentElement) return { global: true }; const u = window.__u; if (!u.visible(this)) return null; const r = this.getBoundingClientRect(); return { ...u.el(this), teclado: this.matches(u.foco) || !!this.querySelector(u.foco) || !!this.closest('a[href],button,summary,label,[tabindex]') || this.tagName === 'LABEL', grande: r.width * r.height > innerWidth * innerHeight * 0.6 }; }` });
      const v = d.result.value; if (!v) continue;
      if (v.global) tipos.forEach((t) => globales.add(t)); else out.push({ ...v, tipos: [...tipos] });
    } catch (e) { /* o nó já não existe */ }
  }
  await cdp.detach().catch(() => {});
  return { globales, nodos: out };
}

async function percurso(ctx, page, url) {
  await page.evaluate(() => { window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); window.__foco = null; document.addEventListener('focus', (e) => { window.__foco = e.composedPath()[0]; }, true); });
  const pasos = []; const vistos = new Set(); let cambio = null, ultimo = null;
  const popup = () => { cambio = 'popup'; }; page.on('popup', popup);
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press('Tab'); await page.waitForTimeout(70);
    if (page.url().split('#')[0] !== url.split('#')[0]) cambio = 'url';
    if (cambio) break;
    const f = await page.evaluate(() => {
      let e = document.activeElement; const recebeu = window.__foco; window.__foco = null;
      // Recebeu o foco e já não o tem: a página retirou-o
      const retirado = (!e || e === document.body) && recebeu && recebeu.isConnected; if (retirado) e = recebeu;
      if (!e || e === document.body) return null;
      const u = window.__u, r = e.getBoundingClientRect(), s = getComputedStyle(e);
      let op = 1; for (let a = e; a; a = a.parentElement) op *= Number(getComputedStyle(a).opacity);
      return { ...u.el(e), retirado: !!retirado, papel: u.papel(e), nombre: u.nombre(e).slice(0, 120), x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), ancho: Math.round(r.width), alto: Math.round(r.height), tabindex: e.tabIndex, fijo: (() => { for (let a = e; a; a = a.parentElement) if (/fixed|sticky/.test(getComputedStyle(a).position)) return true; return false; })(),
        oculto: r.width < 2 || r.height < 2 || s.visibility === 'hidden' || op < 0.05 || r.right + scrollX <= 0 || r.bottom + scrollY <= 0 };
    }).catch(() => null);
    if (!f) { if (pasos.length) break; continue; }
    if (vistos.has(f.xpath)) { if (f.xpath === ultimo && f.papel === 'iframe') continue; break; }
    vistos.add(f.xpath); ultimo = f.xpath; pasos.push(f);
  }
  page.off('popup', popup);
  return { pasos, cambio };
}

async function analizar({ abrir, pagina, viewport, r, ej, avisos }) {
  const paso = async (nombre, fn) => { try { return await fn(); } catch (e) { avisos.push(`${nombre}: ${String(e.message).split('\n')[0].slice(0, 120)}`); return null; } };
  const out = { teclado: null, escala: null, navegacion: null, capturas: [] };
  const res = [];
  const anotar = (regla, items, mensaje, max = 25) => { for (const i of items.slice(0, max)) res.push(r(regla, { veredicto: 'revisar', mensaje: typeof mensaje === 'function' ? mensaje(i) : mensaje, elemento: { xpath: i.xpath, html: i.html } })); };
  const decidir = (regla, items, mensaje, hayContenido = true, n = {}) => { anotar(regla, items, mensaje); ej(regla, items.length ? 'warning' : hayContenido ? 'passed' : 'inapplicable', { candidatos: items.length, ...n }); };

  // ---------- 1. Página normal, com movimento permitido
  const { ctx, page } = await abrir(pagina, viewport, false, { movimento: true });
  try {
    await page.evaluate(UTIL);
    await paso('conteúdo', async () => {
      const c = await page.evaluate(() => {
        const u = window.__u, vis = (s) => [...document.querySelectorAll(s)].filter(u.visible), todo = (l) => l.map(u.el);
        const media = [...document.querySelectorAll('video,audio')], ext = vis('iframe').filter((f) => /youtube|youtu\.be|vimeo|dailymotion|wistia|brightcove|soundcloud|spotify/i.test(f.src));
        const textoPropio = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
        const sens = /\b((bot[aã]o|bot[oó]n|button|menu|men[uú]|caixa|cuadro|coluna|columna|link|liga[cç][aã]o|enlace|[ií]cone|icono)\s+(\S+\s+)?(verde|vermelh[oa]|azul|amarel[oa]|roj[oa]|amarill[oa]|red|green|blue|redond[oa]|quadrad[oa]|cuadrad[oa]|([aà]|a la|da|de la|on the)\s*(direita|esquerda|derecha|izquierda|right|left)))|(green|red|blue|round|square)\s+(button|link|icon|box)\b/i;
        const orden = [];
        for (const e of vis('body *')) { const s = getComputedStyle(e); if (!/flex|grid/.test(s.display)) continue; const h = [...e.children].filter((x) => u.visible(x) && x.textContent.trim()); if (h.length < 2) continue; if (/reverse/.test(s.flexDirection) || h.some((x) => getComputedStyle(x).order !== '0')) orden.push(e); }
        // Fundo efetivo e limites dos campos
        const lum = (v) => { const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(v[0]) + 0.7152 * f(v[1]) + 0.0722 * f(v[2]); };
        const rgb = (t) => { const m = (t.match(/[\d.]+/g) || []).map(Number); return m.length < 3 || !/^rgb/.test(t) ? null : [m[0], m[1], m[2], m[3] === undefined ? 1 : m[3]]; };
        const fondo = (e) => { for (let a = e; a; a = a.parentElement) { const s = getComputedStyle(a); if (s.backgroundImage !== 'none') return null; const v = rgb(s.backgroundColor); if (v && v[3] === 1) return v; if (v && v[3] > 0) return null; } return [255, 255, 255, 1]; };
        const raz = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const campos = vis('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=range]):not([type=file]):not([type=color]),select,textarea').filter((e) => !e.disabled);
        const flojos = [];
        for (const e of campos) { const s = getComputedStyle(e); if (s.boxShadow !== 'none' || s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || (/^(checkbox|radio)$/.test(e.type) && s.appearance !== 'none')) continue; const ext2 = fondo(e.parentElement); const int = rgb(s.backgroundColor); if (!ext2 || !int) continue; const bordes = ['Top', 'Right', 'Bottom', 'Left'].filter((l) => parseFloat(s['border' + l + 'Width']) > 0 && s['border' + l + 'Style'] !== 'none').map((l) => rgb(s['border' + l + 'Color'])).filter((v) => v && v[3] === 1); const mejor = Math.max(int[3] === 1 ? raz(int, ext2) : 1, ...bordes.map((b) => raz(b, ext2))); if (mejor < 3) flojos.push({ ...u.el(e), razon: mejor.toFixed(2) }); }
        const anim = document.getAnimations().filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && a.playState === 'running' && (t.iterations === Infinity || t.activeDuration > 5000) && a.effect.target && u.visible(a.effect.target); }).map((a) => a.effect.target);
        const mov = [...new Set([...anim, ...vis('marquee,blink'), ...vis('video[autoplay]'), ...vis('img').filter((i) => /\.gif(\?|$)/i.test(i.currentSrc))])];
        const enl = [...document.querySelectorAll('a[href]')];
        const formas = { navegacao: !!document.querySelector('nav,[role=navigation]'), pesquisa: !!document.querySelector('[role=search],search,input[type=search],form[action*="search" i],form[action*="busca" i],form[action*="pesquisa" i]') || enl.some((a) => /pesquis|buscar|search/i.test(u.nombre(a))) || vis('button').some((a) => /pesquis|buscar|search/i.test(u.nombre(a))), mapa: enl.some((a) => /mapa (do site|do s[ií]tio|web|del sitio)|sitemap|site map/i.test(u.nombre(a))) };
        const gen = /^(t[ií]tulo|title|heading|encabezado|sec[cç][aã]o|secci[oó]n|section|campo|field|input|texto|text|label|etiqueta)\s*\d*$/i;
        const titulos = vis('h1,h2,h3,h4,h5,h6,[role=heading]'), etiquetas = vis('label');
        return {
          media: { v: todo(media.filter((m) => m.tagName === 'VIDEO')).map((x, i) => ({ ...x, pista: !!media.filter((m) => m.tagName === 'VIDEO')[i].querySelector('track[kind=captions],track[kind=subtitles],track:not([kind])') })), a: todo(media.filter((m) => m.tagName === 'AUDIO')), ext: todo(ext) },
          auto: todo(media.filter((m) => m.autoplay && !m.muted)), sens: todo(vis('body *').filter((e) => sens.test(textoPropio(e)))), orden: todo(orden), campos: campos.length, flojos, mov: todo(mov),
          imagenes: vis('img,svg,canvas,[role=img]').length, formas, gen: todo([...titulos, ...etiquetas].filter((e) => gen.test(u.nombre(e)))), titulos: titulos.length + etiquetas.length,
          formulario: campos.filter((e) => e.type !== 'search' && !e.closest('[role=search],search')).length,
          nav: [...document.querySelectorAll('nav a[href],[role=navigation] a[href],header a[href]')].map((a) => ({ n: u.nombre(a), h: a.href.split('#')[0] })).filter((a) => a.n && /^https?:/.test(a.h)).slice(0, 200)
        };
      });
      const m = c.media, todos = [...m.v, ...m.ext];
      decidir('video-grabado', todos, (i) => (i.pista === undefined ? 'Reproductor externo: comprobar subtítulos y audiodescripción.' : i.pista ? 'Tiene pista de subtítulos: comprobar que son correctos y que hay audiodescripción.' : 'Vídeo sin elemento track de subtítulos.'), false);
      decidir('solo-audio-video', [...m.a, ...todos], 'Comprobar si es solo audio o solo vídeo y si hay transcripción o alternativa.', false);
      ej('directo', todos.length || m.a.length ? 'warning' : 'inapplicable', { multimedia: todos.length + m.a.length });
      decidir('audio-automatico', c.auto, 'Tiene autoplay y no está silenciado: comprobar si suena más de 3 segundos y si hay control.', !!(m.a.length || todos.length));
      decidir('referencia-sensorial', c.sens, 'El texto se refiere a un elemento por posición, forma o color.');
      ej('orden-visual', c.orden.length ? 'warning' : 'passed', { contenedores: c.orden.length }); anotar('orden-visual', c.orden, 'Usa order o una dirección inversa: comparar el orden visual con el de lectura.');
      ej('imagen-texto', c.imagenes ? 'warning' : 'inapplicable', { imagenes: c.imagenes });
      decidir('contraste-control', c.flojos, (i) => `El borde y el fondo del campo llegan como máximo a ${i.razon}:1 respecto a su entorno (mínimo 3:1).`, c.campos > 0, { campos: c.campos });
      decidir('movimiento', c.mov, 'Se mueve sin parar o durante más de 5 segundos: comprobar si se puede pausar.', false);
      ej('destellos', c.mov.length || todos.length ? 'warning' : 'inapplicable', { enMovimiento: c.mov.length, videos: todos.length });
      const n = Object.values(c.formas).filter(Boolean).length;
      if (n < 2) res.push(r('varias-formas', { veredicto: 'revisar', mensaje: `Formas detectadas: ${Object.entries(c.formas).filter(([, v]) => v).map(([k]) => ({ navegacao: 'navegación', pesquisa: 'búsqueda', mapa: 'mapa del sitio' }[k])).join(', ') || 'ninguna'}. No se aplica a pasos de un proceso.`, elemento: { xpath: '/html[1]', html: '<html>' } }));
      ej('varias-formas', n < 2 ? 'warning' : 'passed', c.formas);
      decidir('encabezado-generico', c.gen, 'El texto no describe el tema o la finalidad.', c.titulos > 0, { revisados: c.titulos });
      ej('formulario', c.formulario ? 'warning' : 'inapplicable', { campos: c.formulario });
      ej('mensajes-estado', 'warning', {});
      out.navegacion = c.nav;
    });

    await paso('eventos', async () => {
      const o = await oyentes(ctx, page); const con = (n, ...t) => t.some((x) => n.tipos.includes(x));
      const raton = o.nodos.filter((n) => !n.teclado && !n.grande && con(n, 'click', 'mousedown', 'pointerdown', 'mouseup'));
      const puntero = await page.evaluate((ya) => { const u = window.__u; return [...document.querySelectorAll('body *')].filter((e) => { if (e.closest('svg') && e.tagName !== 'svg') return false; const s = getComputedStyle(e); return s.cursor === 'pointer' && (!e.parentElement || getComputedStyle(e.parentElement).cursor !== 'pointer') && u.visible(e) && !e.matches(u.foco) && !e.querySelector(u.foco) && !e.closest('a,button,label,summary,[tabindex],:disabled'); }).map(u.el).filter((x) => !ya.includes(x.xpath)); }, raton.map((x) => x.xpath));
      decidir('solo-raton', [...raton.map((x) => ({ ...x, m: `Escucha ${x.tipos.filter((t) => /click|mouse|pointer/.test(t)).join(', ')} y no recibe el foco.` })), ...puntero.map((x) => ({ ...x, m: 'Tiene cursor de mano y no recibe el foco.' }))], (i) => i.m);
      const teclas = ['keydown', 'keypress', 'keyup'].filter((t) => o.globales.has(t));
      if (teclas.length) res.push(r('atajo-global', { veredicto: 'revisar', mensaje: `Eventos globales: ${teclas.join(', ')}. Comprobar si alguna letra, número o símbolo suelto activa una acción.`, elemento: { xpath: '/html[1]', html: '<html>' } }));
      ej('atajo-global', teclas.length ? 'warning' : 'inapplicable', { eventos: teclas.length });
      decidir('gesto', o.nodos.filter((n) => con(n, 'touchmove', 'gesturestart', 'gesturechange') && !n.grande), 'Escucha gestos: comprobar si hay una alternativa de un solo toque.', false);
      decidir('accion-al-pulsar', o.nodos.filter((n) => con(n, 'mousedown', 'pointerdown', 'touchstart') && !con(n, 'click', 'mouseup', 'pointerup', 'touchend') && !n.grande), 'Actúa al pulsar y no al soltar: comprobar si la acción se puede cancelar.', false);
      const mov = ['devicemotion', 'deviceorientation'].filter((t) => o.globales.has(t));
      if (mov.length) res.push(r('movimiento-dispositivo', { veredicto: 'revisar', mensaje: `Escucha ${mov.join(', ')}.`, elemento: { xpath: '/html[1]', html: '<html>' } }));
      ej('movimiento-dispositivo', mov.length ? 'warning' : 'inapplicable', {});
    });

    await paso('hover', async () => {
      const alvos = await page.evaluate(() => { const u = window.__u; return [...document.querySelectorAll('a[href],button,[aria-describedby],[aria-haspopup],[tabindex="0"],[class*=tooltip i],abbr')].filter(u.visible).slice(0, 40).map(u.el); });
      const ver = () => page.evaluate(() => { const u = window.__u; return [...document.querySelectorAll('body *')].slice(0, 5000).filter((e) => u.visible(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map(window.__xp); });
      const achados = []; let provados = 0;
      const url = page.url();
      for (const a of alvos) {
        await page.mouse.move(1, 1); await page.waitForTimeout(60);
        const c = await page.evaluate((x) => { const e = document.evaluate(x, document, null, 9, null).singleNodeValue; if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }, a.xpath);
        if (!c) continue; provados++;
        const antes = new Set(await ver()); await page.mouse.move(c.x, c.y); await page.waitForTimeout(350);
        const novos = (await ver()).filter((x) => !antes.has(x)); if (!novos.length) continue;
        await page.keyboard.press('Escape'); await page.waitForTimeout(200);
        const cerra = !(await ver()).includes(novos[0]);
        let mantem = null;
        if (!cerra) { const d = await page.evaluate((x) => { const e = document.evaluate(x, document, null, 9, null).singleNodeValue; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, novos[0]); if (d) { await page.mouse.move(d.x, d.y, { steps: 8 }); await page.waitForTimeout(300); mantem = (await ver()).includes(novos[0]); } }
        achados.push({ ...a, cerra, mantem });
        if (page.url() !== url) break;
      }
      decidir('hover-foco', achados, (i) => `Aparece contenido al pasar el puntero. Con Esc ${i.cerra ? 'se cierra' : 'no se cierra'}.${i.mantem === null ? '' : i.mantem ? ' Se mantiene al llevar el puntero encima.' : ' Desaparece al llevar el puntero encima.'}`, false, { provados });
    });
  } finally { await ctx.close(); }

  // ---------- 2. Teclado, numa carga nova
  await paso('teclado', async () => {
    const k = await abrir(pagina, viewport);
    try {
      await k.page.evaluate(UTIL);
      const p = await percurso(k.ctx, k.page, k.page.url());
      const saltos = [];
      p.pasos.forEach((f, i) => { const a = p.pasos[i - 1]; if (f.tabindex > 0) saltos.push({ ...f, i, m: `tabindex="${f.tabindex}": altera el orden natural.` }); else if (a && !a.fijo && !f.fijo && !a.oculto && !f.oculto && f.y + f.alto < a.y - 40 && f.x <= a.x + 5) saltos.push({ ...f, i, m: `El foco retrocede: pasa de y=${a.y} px a y=${f.y} px sin cambiar de columna.` }); });
      decidir('orden-foco', saltos, (i) => i.m, p.pasos.length > 0, { focos: p.pasos.length });
      decidir('foco-retirado', p.pasos.filter((f) => f.retirado), 'Recibe el foco con Tab y lo pierde de inmediato (por ejemplo, onfocus="blur()"): no se puede activar con teclado.', p.pasos.length > 0);
      decidir('foco-invisible', p.pasos.filter((f) => f.oculto && f.papel !== 'iframe'), 'Recibe el foco y no se ve en pantalla.', p.pasos.length > 0);
      const u = p.pasos[p.pasos.length - 1];
      if (p.cambio) res.push(r('cambio-al-foco', { veredicto: 'revisar', mensaje: p.cambio === 'url' ? 'La página cambió de dirección al avanzar con Tab.' : 'Se abrió una ventana al avanzar con Tab.', elemento: u ? { xpath: u.xpath, html: u.html } : { xpath: '/html[1]', html: '<html>' } }));
      ej('cambio-al-foco', p.cambio ? 'warning' : p.pasos.length ? 'passed' : 'inapplicable', {});
      const s = await k.page.evaluate((xs) => xs.map((x) => document.evaluate(x, document, null, 9, null).singleNodeValue).filter((e) => e && e.matches('a[href^="#"]') && /salt|skip|pular|ir (al|para|a) /i.test(window.__u.nombre(e))).map((e) => ({ ...window.__u.el(e), destino: e.hash.slice(1), existe: !!(e.hash.length > 1 && (document.getElementById(decodeURIComponent(e.hash.slice(1))) || document.getElementsByName(e.hash.slice(1))[0])) })), p.pasos.slice(0, 5).map((f) => f.xpath));
      decidir('saltar-contenido', s.filter((x) => !x.existe), (i) => `El destino «#${i.destino}» no existe.`, s.length > 0);
      const probl = new Map(); saltos.forEach((x) => probl.set(x.i, 'ordem')); p.pasos.forEach((f, i) => { if (f.retirado) probl.set(i, 'retirado'); else if (f.oculto && f.papel !== 'iframe') probl.set(i, 'invisivel'); else if (!f.nombre && f.papel !== 'iframe') probl.set(i, 'sem-nome'); });
      out.teclado = { cambio: p.cambio, cortado: p.pasos.length >= 200, pasos: p.pasos.map((f, i) => ({ papel: f.papel, nombre: f.nombre, xpath: f.xpath, aviso: probl.get(i) || null })) };
    } finally { await k.ctx.close(); }
  });

  // ---------- 3. Texto a 200 % (zoom e só texto) e espaçamento do texto
  await paso('ampliação', async () => {
    const vistas = []; const foto = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); out.capturas.push({ id, buffer: await p.screenshot({ type: 'jpeg', quality: 70, animations: 'disabled' }) }); };
    const medir = (p) => p.evaluate(() => ({ cortados: window.__u.cortados(), ancho: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), visible: document.documentElement.clientWidth }));
    const novos = (d, b) => Object.entries(d.cortados).filter(([x, v]) => !b.cortados[x] || v.x > b.cortados[x].x + 6 || v.y > b.cortados[x].y + 6).map(([xpath, v]) => ({ xpath, ...v }));
    const emitir = (id, regla, d, base) => { const l = novos(d, base); decidir(regla, l, (i) => `El texto queda recortado (${i.x} px en horizontal, ${i.y} px en vertical).`); vistas.push({ id, cortados: l.length, desborda: d.ancho > d.visible + 2 && !(base.ancho > base.visible + 2) ? d.ancho - d.visible : 0 }); };
    const b = await abrir(pagina, { width: 1280, height: 800 });
    try {
      await b.page.evaluate(UTIL); const base = await medir(b.page); await foto(b.page, 'base'); vistas.push({ id: 'base', cortados: Object.keys(base.cortados).length, desborda: 0 });
      await b.page.evaluate(() => { const l = [...document.querySelectorAll('body *')].filter((e) => e.matches('input,select,textarea,button') || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, f] of l) e.style.setProperty('font-size', `${f * 2}px`, 'important'); });
      await b.page.waitForTimeout(400); emitir('texto-200', 'texto-200', await medir(b.page), base); await foto(b.page, 'texto-200');
      await b.ctx.close();
      const e = await abrir(pagina, { width: 1280, height: 800 });
      try {
        await e.page.evaluate(UTIL); const base2 = await medir(e.page);
        await e.page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }' });
        await e.page.waitForTimeout(400); emitir('espaciado', 'espaciado-texto', await medir(e.page), base2); await foto(e.page, 'espaciado');
      } finally { await e.ctx.close(); }
      // Zoom do navegador a 200 % numa janela de 1280×800: 640×400 px CSS com o dobro da densidade
      const z = await abrir(pagina, { width: 640, height: 400 }, false, { escala: 2 });
      try { await z.page.evaluate(UTIL); emitir('zoom-200', 'zoom-200', await medir(z.page), base); await foto(z.page, 'zoom-200'); } finally { await z.ctx.close(); }
    } finally { await b.ctx.close().catch(() => {}); }
    const orden = ['base', 'zoom-200', 'texto-200', 'espaciado'];
    out.escala = { vistas: vistas.sort((x, y) => orden.indexOf(x.id) - orden.indexOf(y.id)) };
  });

  return { resultados: res, ...out };
}

module.exports = { PWX, analizar };
