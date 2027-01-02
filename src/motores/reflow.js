'use strict';
// Reflow (1.4.10) a 320 px: só há erro se a página se deslocar mesmo na horizontal por causa de conteúdo sem exceção.
// O critério excetua o que precisa de duas dimensões (tabelas de dados, mapas, diagramas, vídeo…): esses casos ficam «a validar».

const MEDIR = () => {
  const de = document.documentElement, b = document.body, vw = de.clientWidth, cs = getComputedStyle, MARGEM = 2;
  const corta = (v) => /hidden|clip/.test(v);
  // O overflow do <html> aplica-se à janela; se for visible, aplica-se o do <body>
  const ox = cs(de).overflowX !== 'visible' ? cs(de).overflowX : cs(b).overflowX;
  const mover = (alvo) => { const x0 = alvo.scrollLeft; let d = 0; for (const x of [1e6, -1e6]) { alvo.scrollTo({ left: x, behavior: 'instant' }); d = Math.max(d, Math.abs(alvo.scrollLeft)); } alvo.scrollTo({ left: x0, behavior: 'instant' }); return d; };
  // Sem doctype moderno (quirks mode) quem desloca a janela é o <body>, não o <html>
  const janela = document.scrollingElement || de;
  const deslocamento = () => Math.max(corta(ox) ? 0 : mover(janela), cs(de).overflowX !== 'visible' && !corta(cs(b).overflowX) ? mover(b) : 0);
  const ancho = Math.max(de.scrollWidth, b.scrollWidth);
  const item = (e, extra) => ({ xpath: window.__xp(e), html: e.outerHTML.slice(0, 200), ...extra });
  const MAX = 25, out = { ancho, visible: vw, desplaza: deslocamento(), fallos: [], excepciones: [], cortados: [], totalCortados: 0, totalFallos: 0, totalExcepciones: 0 };
  const rtl = cs(de).direction === 'rtl';
  const passa = (r) => (rtl ? r.left < -MARGEM : r.right > vw + MARGEM);
  // Dentro de um contentor próprio com deslocamento ou corte, o elemento não alarga a página
  const contido = (e) => { for (let p = e; p && p !== b && p !== de; p = p.parentElement) { if (cs(p).position === 'fixed') return true; if (p !== e && /(auto|scroll|hidden|clip)/.test(cs(p).overflowX)) return true; } return false; };
  const fora = () => [...b.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && passa(r) && !contido(e); });
  // Texto cuja linha sai do ecrã, mesmo que a caixa do elemento não saia
  const linhas = (filtro, ignorar = contido) => { const l = new Map(), w = document.createTreeWalker(b, 4); let n; while ((n = w.nextNode())) { const e = n.parentElement; if (!n.textContent.trim() || l.has(e) || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(e.tagName) || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(n); const r = [...g.getClientRects()].find((x) => x.width > 2 && x.height > 2 && filtro(x)); if (r && !ignorar(e, r)) l.set(e, r); } return l; };

  const sai = (r) => r.right > vw + 3 || r.left < -3, inteiro = (r, faixa = 1) => r.left >= vw - faixa || r.right <= faixa;
  const escondido = (e, r) => {
    if (r.right <= 1 && parseFloat(cs(e).textIndent) < 0) return true;
    for (let p = e; p && p !== b && p !== de; p = p.parentElement) {
      const s = cs(p), q = p.getBoundingClientRect();
      if (p !== e && /(auto|scroll|hidden|clip)/.test(s.overflowX) && (r.right > q.right + 3 || r.left < q.left - 3)) return true;
      if ((/absolute|fixed/.test(s.position) || s.transform !== 'none' || (s.translate && s.translate !== 'none')) && inteiro(q, 16)) return true;
    }
    return false;
  };
  const proprios = 'img:not([alt=""]),video,canvas,iframe,object,embed,svg[role=img],svg[aria-label],button,input:not([type=hidden]),select,textarea,[role=button],[role=img]';
  if (out.desplaza > MARGEM) {
    const excecao = (e) => (e.tagName === 'TABLE' ? !/^(presentation|none)$/.test(e.getAttribute('role') || '') : e.matches('img,picture,video,iframe,canvas,svg,math,object,embed,[role=img],[role=application],[role=table],[role=grid],[role=treegrid],.leaflet-container,.gm-style,.mapboxgl-map,.maplibregl-map,.ol-viewport'));
    const exterior = (e) => { let x = null; for (let a = e; a && a !== b; a = a.parentElement) if (excecao(a)) x = a; return x; };
    const ex = [...new Set(fora().map(exterior).filter(Boolean))];
    out.totalExcepciones = ex.length; out.excepciones = ex.slice(0, MAX).map((e) => item(e, { derecha: Math.round(e.getBoundingClientRect().right), tag: e.tagName.toLowerCase() }));
    // Sem o conteúdo excetuado, a página ainda se desloca? Então há outra causa
    const antes = ex.map((e) => [e, e.getAttribute('style')]);
    try {
      for (const e of ex) e.style.setProperty('display', 'none', 'important');
      if (!ex.length || deslocamento() > MARGEM) {
        const tf = fora(), tl = tf.length ? [] : [...linhas(passa)], f = tf.slice(0, MAX), l = tl.slice(0, MAX); out.totalFallos = tf.length + tl.length;
        out.fallos = [...f.map((e) => item(e, { derecha: Math.round(e.getBoundingClientRect().right) })), ...l.map(([e, r]) => item(e, { derecha: Math.round(r.right) }))];
        // Só é falha provada se for preciso deslocar para ler texto ou usar um controlo. Um painel guardado de propósito fora do ecrã não conta
        const guardado = (e, r) => contido(e) || escondido(e, r);
        out.perdida = linhas(passa, guardado).size > 0 || [...b.querySelectorAll(proprios)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && passa(r) && !guardado(e, r) && !e.closest('[aria-hidden=true]') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); });
        if (!out.fallos.length) out.fallos = [{ xpath: '/html[1]', html: '<html>' }];
      }
    } finally { for (const [e, s] of antes) if (s === null) { e.setAttribute('style', ''); e.removeAttribute('style'); } else e.setAttribute('style', s); }
  } else {
    // A página não se desloca: o que passa da borda não se alcança. Critério usado:
    // - conta o texto e os elementos com conteúdo próprio (imagens com alternativa, botões, campos, multimédia) cortados ou totalmente fora;
    // - um bloco absoluto, fixo ou com transform que esteja INTEIRO fora do ecrã (até 16 px de margem) é o padrão dos menus laterais e do texto só para
    //   leitores de ecrã: não se assinala. O mesmo para o text-indent negativo que esconde o texto de um logótipo;
    // - no fluxo normal não há sinal fiável que separe um menu escondido de conteúdo perdido: fica a validar, nunca como erro;
    // - o que um contentor próprio esconde ou desloca (carrosséis, tabelas com deslocamento) não é cortado pela página.
    const l = linhas(sai, escondido);
    for (const e of b.querySelectorAll(proprios)) { const r = e.getBoundingClientRect(); if (r.width > 2 && r.height > 2 && sai(r) && !e.closest('[aria-hidden=true]') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !escondido(e, r)) l.set(e, r); }
    // Um resultado por bloco: sobe enquanto o pai também estiver inteiro fora
    const blocos = new Map();
    for (let [e, r] of l) { const fuera = inteiro(r); if (fuera) for (let p = e.parentElement; p && p !== b; p = p.parentElement) { const q = p.getBoundingClientRect(); if (!q.width || !inteiro(q)) break; e = p; r = q; } blocos.set(e, { izquierda: Math.round(r.left), derecha: Math.round(r.right), fuera }); }
    for (const e of [...blocos.keys()]) for (let p = e.parentElement; p; p = p.parentElement) if (blocos.has(p)) { blocos.delete(e); break; }
    out.totalCortados = blocos.size; out.cortados = [...blocos].slice(0, MAX).map(([e, x]) => item(e, x));
  }
  return out;
};

async function medirReflow(page) { return page.evaluate(MEDIR); }

module.exports = { medirReflow };
