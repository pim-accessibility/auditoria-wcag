'use strict';
// Percurso de teclado partilhado: carrega em Tab desde o início da página e segue o foco, também dentro de shadow roots abertos e de
// iframes da mesma origem. Um sentinela focável, invisível e fora do layout, no fim do documento, prova que o foco sai da página.
// Só há armadilha se o foco repetir uma volta sem elementos novos e nem Esc nem Shift+Tab o libertarem.

// Repetições seguidas num controlo com paragens internas (áudio, vídeo, data, iframe de outra origem) antes de passar à frente
const MAX_INTERNOS = 60;
// Paragens seguidas em que a página cancelou o Tab nesse mesmo controlo: já não são paragens internas, é o foco preso
const MAX_CANCELADOS = 8;

const PREPARAR = () => {
  const fim = new AbortController(), o = { capture: true, signal: fim.signal };
  const T = window.__tec = { fim, ids: new WeakMap(), n: 0, recebeu: null, prevenido: false, inertes: [] };
  const corpo = (d, e) => !e || e === d.body || e === d.documentElement;
  T.ativo = () => {
    let e = document.activeElement; if (corpo(document, e)) return null;
    for (;;) {
      if (e.shadowRoot && e.shadowRoot.activeElement) { e = e.shadowRoot.activeElement; continue; }
      let d = null; if (/^I?FRAME$/.test(e.tagName)) try { d = e.contentDocument; } catch (z) { /* outra origem */ }
      if (!d || corpo(d, d.activeElement)) return e;
      e = d.activeElement;
    }
  };
  T.id = (e) => { if (!T.ids.has(e)) T.ids.set(e, ++T.n); return T.ids.get(e); };
  T.pai = (e) => { if (e.parentElement) return e.parentElement; const r = e.getRootNode(); if (r.host) return r.host; try { return e.ownerDocument.defaultView.frameElement; } catch (z) { return null; } };
  // Deslocamento do documento do elemento em relação à janela principal
  T.desl = (e) => { let x = 0, y = 0; for (let w = e.ownerDocument.defaultView; w && w !== window;) { const f = w.frameElement; if (!f) break; const r = f.getBoundingClientRect(); x += r.left + f.clientLeft; y += r.top + f.clientTop; w = f.ownerDocument.defaultView; } return { x, y }; };
  // Controlos onde o Tab para várias vezes sem que document.activeElement mude
  T.interno = (e) => /^(AUDIO|VIDEO|IFRAME|FRAME|OBJECT|EMBED)$/.test(e.tagName) || (e.tagName === 'INPUT' && /^(date|time|datetime-local|month|week)$/.test(e.type))
    || (!e.shadowRoot && (e.tagName.includes('-') || (/^(ARTICLE|ASIDE|BLOCKQUOTE|DIV|FOOTER|H[1-6]|HEADER|MAIN|NAV|P|SECTION|SPAN)$/.test(e.tagName) && !e.hasAttribute('tabindex') && !e.isContentEditable && e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth))); // hospedeiro de um shadow root fechado
  T.rotulo = (e) => { const t = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 40); return `<${e.tagName.toLowerCase()}>${t ? ` «${t}»` : ''}`; };
  const s = T.s = document.createElement('div'); s.tabIndex = 0; s.id = '__sentinela';
  s.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;width:1px!important;height:1px!important;opacity:0!important;pointer-events:none!important;outline:none!important';
  const escutar = (d) => {
    d.addEventListener('focus', (ev) => { const e = ev.composedPath()[0]; if (e.nodeType === 1 && e !== s) T.recebeu = e; }, o);
    d.defaultView.addEventListener('keydown', (ev) => { if (ev.key === 'Tab') setTimeout(() => { T.prevenido = ev.defaultPrevented; }, 0); }, o);
    for (const f of d.querySelectorAll('iframe,frame')) { let c = null; try { c = f.contentDocument; } catch (z) { /* outra origem */ } if (c && c.defaultView) escutar(c); }
  };
  escutar(document);
  // Com deslocamento suave, a posição do elemento seria lida a meio do movimento
  const h = document.documentElement; T.estilo = h.getAttribute('style'); h.style.setProperty('scroll-behavior', 'auto', 'important');
  window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur();
  // Com autofocus, o Tab seguinte partiria do meio da página: começar no sentinela faz o percurso dar a volta para o início
  document.documentElement.appendChild(s); s.focus({ preventScroll: true }); s.blur(); T.recebeu = null;
};
const PASSO = (medir) => {
  const T = window.__tec; if (!T) return { perdido: true };
  let e = T.ativo(); const recebeu = T.recebeu, prevenido = T.prevenido; T.recebeu = null; T.prevenido = false;
  if (e === T.s) return { saiu: true };
  // Recebeu o foco e já não o tem: a página retirou-o
  const retirado = !e && !!recebeu && recebeu.isConnected; if (retirado) e = recebeu;
  const modal = !!document.querySelector('dialog:modal');
  if (!e) return { nada: true, modal };
  T.atual = e;
  return { id: T.id(e), xpath: window.__xp(e), html: e.outerHTML.slice(0, 300), rotulo: T.rotulo(e), interno: T.interno(e), prevenido, retirado, modal, ...(medir ? medir(e, T) : {}) };
};
const LIMPAR = () => {
  const T = window.__tec; if (!T) return;
  const h = document.documentElement; h.setAttribute('style', T.estilo || ''); if (T.estilo === null) h.removeAttribute('style');
  T.fim.abort(); T.s.remove(); T.inertes.forEach((e) => e.removeAttribute('inert')); delete window.__tec;
  if (document.activeElement) document.activeElement.blur();
};

const MOTIVO = {
  limite: (n) => `limite de ${n} paragens atingido`, perdido: () => 'o foco perdeu-se a meio da página', cambio: () => 'a página mudou de endereço ou abriu uma janela ao receber o foco',
  retido: () => 'o Tab não avança a partir de um grupo de elementos, embora Shift+Tab ou Esc saiam dele', modal: () => 'um diálogo modal que o Esc não fecha impede o acesso ao resto da página', trampa: () => 'o foco não sai de um grupo de elementos'
};

/**
 * Percorre a página com Tab. «medir(e, T)» corre na página em cada paragem e junta os seus campos ao passo.
 * Devolve { pasos (uma vez cada elemento), trampa: { ciclo } | null, truncado: motivo | null, cambio: 'url' | 'popup' | null,
 * alterou (usou Esc: a página pode já não ser a inicial), pulsaciones, fim }.
 */
async function percorrer(page, { max = 300, pausa = 60, medir = null } = {}) {
  const url = page.url().split('#')[0], pasos = [], vistos = new Set(), saltados = [];
  let volta = new Map(), cambio = null, trampa = null, fim = 'limite', pulsaciones = 0, internos = 0, cancelados = 0, alterou = false, nulos = 0, saidas = 0, ultimo = null, pendente = null;
  const popup = () => { cambio = 'popup'; }; page.on('popup', popup);
  const expr = `(${PASSO})(${medir ? medir.toString() : 'null'})`;
  const tecla = async (k, ms = pausa) => { await page.keyboard.press(k); pulsaciones++; await page.waitForTimeout(ms); };
  const ver = async () => {
    const f = await page.evaluate(expr).catch(async () => { await page.waitForTimeout(300); return { perdido: true }; });
    if (!cambio && (f.perdido || page.url().split('#')[0] !== url)) cambio = 'url';
    return f;
  };
  // Tenta sair do ciclo: 'esc' (o percurso pode continuar), 'atras' (só recua), 'modal' (volta normal de um <dialog>) ou null
  const libertar = async () => {
    const passos = [...volta.values()], n = passos.length + 1 + passos.filter((f) => f.interno).length * 12;
    const fora = (f) => cambio || f.saiu || (f.id && !volta.has(f.id));
    alterou = true; await tecla('Escape', 250);
    for (let i = 0, f = await ver(); ; f = await ver()) { if (fora(f)) { pendente = f; return 'esc'; } if (i++ >= n) break; await tecla('Tab'); }
    for (let i = 0; i < n; i++) { await tecla('Shift+Tab'); const f = await ver(); if (fora(f) || f.nada) return 'atras'; }
    return passos.every((f) => f.modal && !f.prevenido) ? 'modal' : null;
  };
  await page.evaluate(PREPARAR);
  try {
    for (let n = 0; n < max;) {
      let f = pendente; pendente = null;
      if (!f) { await tecla('Tab'); f = await ver(); }
      if (cambio) { fim = 'cambio'; break; }
      if (f.saiu) { fim = 'saida'; break; }
      if (f.nada) {
        n++; if (++nulos < 4 && !(f.modal && pasos.length)) continue;
        // Diálogo modal nativo: o sentinela está inerte e o foco sai para o browser. O Esc permite ver o resto da página
        if (f.modal) { alterou = true; await tecla('Escape', 250); if (!(await ver()).modal) { nulos = 0; continue; } fim = 'modal'; break; }
        fim = pasos.length ? 'perdido' : 'saida'; break;
      }
      nulos = 0;
      if (f.interno && f.id === ultimo) cancelados = f.prevenido ? cancelados + 1 : 0; else cancelados = 0;
      if (cancelados >= MAX_CANCELADOS) volta.set(f.id, f); // segue para a confirmação da armadilha
      else if (f.interno && f.id === ultimo) {
        if (++internos < MAX_INTERNOS) continue;
        // Demasiadas paragens internas: fica registado e o percurso segue no elemento seguinte
        saltados.push(f.rotulo); await page.evaluate(() => { const T = window.__tec; T.atual.setAttribute('inert', ''); T.inertes.push(T.atual); }).catch(() => {});
        internos = 0; cancelados = 0; ultimo = null; continue;
      }
      internos = 0; ultimo = f.id; n++;
      if (!vistos.has(f.id)) { vistos.add(f.id); pasos.push(f); volta = new Map(); continue; }
      if (!volta.has(f.id)) { volta.set(f.id, f); continue; }
      // Uma volta completa sem nenhum elemento novo
      const l = saidas < 3 ? await libertar() : 'atras';
      if (l === 'esc') { saidas++; volta = new Map(); ultimo = null; continue; }
      if (!l) trampa = { ciclo: [...volta.values()] };
      fim = l === 'atras' ? 'retido' : l || 'trampa'; break;
    }
  } finally { page.off('popup', popup); await page.evaluate(LIMPAR).catch(() => {}); }
  const motivos = [...(fim === 'saida' ? [] : [MOTIVO[fim](max)]), ...saltados.map((x) => `${x} tem mais de ${MAX_INTERNOS} paragens internas`)];
  return { pasos, trampa, truncado: motivos.join('; ') || null, cambio, alterou, pulsaciones, fim };
}

// Quem tapa por completo o elemento (os 5 pontos), visto em cada documento até à janela principal; null se algum ponto se vê
function tapado(e) {
  const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
  let n = 0, por = '';
  for (const [px, py] of [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [r.left + r.width / 2, r.top + r.height / 2]]) {
    for (let a = e, x = px, y = py; a;) {
      const w = a.ownerDocument.defaultView, raiz = a.getRootNode();
      if (x < 0 || y < 0 || x >= w.innerWidth || y >= w.innerHeight) break; // fora do ecrã: não é «tapado»
      const t = raiz.elementFromPoint(x, y);
      if (t && !(t === a || a.contains(t) || t.contains(a) || (raiz.host && (t === raiz.host || t.contains(raiz.host))) || (a.labels && [...a.labels].some((l) => l.contains(t))))) { n++; const c = t.closest('header,footer,dialog,[role=dialog]') || t; por = por || `${c.tagName.toLowerCase()}.${String(c.className).split(' ')[0]}`; break; }
      if (raiz.host) { a = raiz.host; continue; }
      const f = w.frameElement; if (!f) break;
      const b = f.getBoundingClientRect(); x += b.left + f.clientLeft; y += b.top + f.clientTop; a = f;
    }
  }
  return n === 5 ? por : null;
}

module.exports = { percorrer, tapado };
