'use strict';
// Medição do contraste em píxeis: fotografa o fundo real sem o texto e compõe sobre cada píxel a cor do texto,
// com a sua transparência e a opacidade dos antepassados. O que não se pode calcular com rigor sai como «inconclusa».
const { PNG } = require('pngjs');
const { manipular } = require('../localizador');

const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const razon = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Qualquer cor CSS (rgba, oklch, color-mix…) convertida pelo próprio browser: pintada sobre preto e sobre branco
// dá a cor pré-multiplicada e o alfa. null se o browser não a aceitar.
const FONTE_COR = `window.__cor = window.__cor || (function () {
  const c = document.createElement('canvas'); c.width = 2; c.height = 1; const g = c.getContext('2d', { willReadFrequently: true }); const ya = new Map();
  return function (css) {
    if (ya.has(css)) return ya.get(css);
    let v = null;
    if (CSS.supports('color', css)) {
      g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.fillStyle = '#fff'; g.fillRect(1, 0, 1, 1); g.fillStyle = css; g.fillRect(0, 0, 2, 1);
      const d = g.getImageData(0, 0, 2, 1).data, a = 1 - (d[4] - d[0] + d[5] - d[1] + d[6] - d[2]) / 765;
      v = { pre: [d[0], d[1], d[2]], a, rgba: a ? [d[0] / a, d[1] / a, d[2] / a, a] : [0, 0, 0, 0] };
    }
    ya.set(css, v); return v;
  };
})();`;

// Corre no documento do elemento
const INFO = (e, quieto = false) => {
  if (!quieto) e.scrollIntoView({ block: 'center', behavior: 'instant' });
  const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const pai = (x) => { if (x.parentElement) return x.parentElement; const z = x.getRootNode(); if (z.host) return z.host; try { return x.ownerDocument.defaultView.frameElement; } catch (k) { return null; } };
  const s = getComputedStyle(e), fs = parseFloat(s.fontSize), fw = Number(s.fontWeight) || 400;
  const comFundo = (x) => [getComputedStyle(x), ...['::before', '::after'].map((p) => getComputedStyle(x, p)).filter((p) => p.content !== 'none' && p.content !== 'normal')].some((c) => c.backgroundImage !== 'none' || (window.__cor(c.backgroundColor) || { a: 1 }).a > 0);
  // ¿Imagen, vídeo, canvas o fondo con imagen/degradado debajo del texto?
  const pila = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  let sobre = pila.some((x) => /^(IMG|VIDEO|CANVAS|PICTURE)$/.test(x.tagName) || (x.tagName === 'svg' && x !== e && !e.contains(x)));
  const camino = []; for (let a = e; a; a = pai(a)) camino.push(a);
  for (const a of camino) {
    if (sobre) break;
    if (getComputedStyle(a).backgroundImage !== 'none') sobre = true;
    for (const ps of ['::before', '::after']) { const p = getComputedStyle(a, ps); if (p.content !== 'none' && p.backgroundImage && p.backgroundImage !== 'none') sobre = true; }
  }
  // Transparência total e casos em que a cor final não se obtém compondo o texto sobre a fotografia do fundo
  let opacidad = 1, motivo = null;
  camino.forEach((a, i) => {
    const c = getComputedStyle(a), o = Number(c.opacity);
    if (c.mixBlendMode !== 'normal') motivo = motivo || 'mix-blend-mode';
    if (c.filter !== 'none') motivo = motivo || 'filter';
    if (c.maskImage && c.maskImage !== 'none') motivo = motivo || 'mask';
    if (/text/.test(c.backgroundClip || c.webkitBackgroundClip || '')) motivo = motivo || 'background-clip: text';
    if (o < 1) { opacidad *= o; if (camino.slice(0, i + 1).some(comFundo) || pila.some((x) => a.contains(x) && !e.contains(x) && (comFundo(x) || /^(IMG|VIDEO|CANVAS|svg)$/.test(x.tagName)))) motivo = motivo || 'grupo con opacidad y fondo propio'; }
  });
  if (s.textShadow !== 'none' || parseFloat(s.webkitTextStrokeWidth) > 0) motivo = motivo || 'sombra o contorno de texto';
  // La 1.4.3 exime a los controles desactivados y a los logotipos
  if (e.closest(':disabled,[aria-disabled=true]') || (e.closest('label') && e.closest('label').control && e.closest('label').control.disabled)) motivo = motivo || 'control desactivado';
  // Palabra completa y bloque pequeño: ni «catálogo», ni «diálogo», ni la clase wp-custom-logo del body
  const marca = (x) => !/^(BODY|HTML|MAIN|HEADER|NAV)$/.test(x.tagName) && /(^|[\s_-])logo(tipo|type)?s?([\s_-]|$)/i.test(`${x.getAttribute('class') || ''} ${x.id}`) && x.textContent.trim().length <= 60;
  if (camino.slice(0, 4).some(marca)) motivo = motivo || 'posible logotipo';
  const css = s.webkitTextFillColor || s.color, cor = window.__cor(css);
  // Líneas de texto del propio elemento (o de los descendientes del mismo color): solo cuenta el fondo que hay debajo de las letras
  const nodos = (x, hijos) => { const w = document.createTreeWalker(x, 4), l = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && (hijos ? (getComputedStyle(n.parentElement).webkitTextFillColor || getComputedStyle(n.parentElement).color) === css : n.parentNode === x)) l.push(n); return l; };
  const propios = nodos(e, false), lineas = [];
  for (const n of propios.length ? propios : nodos(e, true)) { const g = document.createRange(), t = n.textContent; g.setStart(n, t.length - t.trimStart().length); g.setEnd(n, t.trimEnd().length); for (const q of g.getClientRects()) if (q.width >= 1 && q.height >= 1) lineas.push({ x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height }); }
  // Otro elemento (un aviso, un panel) puede tapar el texto: lo fotografiado no sería su fondo
  if (lineas.slice(0, 5).some((q) => { const t = document.elementFromPoint(r.left + q.x + q.w / 2, r.top + q.y + q.h / 2); return t && t !== e && !e.contains(t) && !t.contains(e); })) motivo = motivo || 'texto tapado por otro elemento';
  if (e.namespaceURI !== 'http://www.w3.org/1999/xhtml') motivo = motivo || 'texto SVG';
  if (!cor) motivo = motivo || 'color no interpretable'; else if (cor.a * opacidad < 0.02) motivo = motivo || 'texto transparente';
  return { motivo, cor, opacidad: opacidad, color: css, grande: fs >= 24 || (fs >= 18.66 && fw >= 700), sobreImagen: sobre, lineas };
};
// Texto oculto para fotografiar solo el fondo real; se guarda el atributo style exacto de cada nodo
const OCULTAR = (e) => { const l = window.__estilos = []; for (const n of [e, ...e.querySelectorAll('*')]) { if (!n.style) continue; l.push([n, n.getAttribute('style')]); for (const [k, v] of [['transition', 'none'], ['color', 'transparent'], ['-webkit-text-fill-color', 'transparent'], ['text-shadow', 'none']]) n.style.setProperty(k, v, 'important'); } };
// Primero sin transición, para que la vuelta al color original sea inmediata. Sin el setAttribute previo, Chrome deja un style="" vacío
const REPONER = () => { const l = window.__estilos || []; delete window.__estilos; const poner = ([n, v]) => { if (v === null) { n.setAttribute('style', ''); n.removeAttribute('style'); } else n.setAttribute('style', v); }; for (const x of l) { poner(x); x[0].style.setProperty('transition', 'none', 'important'); } if (l.length) void getComputedStyle(l[0][0]).color; l.forEach(([n]) => void getComputedStyle(n).color); l.forEach(poner); };

// Corre na página: o que se decide sem fotografia, para muitos elementos de uma vez. undefined: é preciso medir esse um a um
const SEM_FOTO = (info, xs, vp) => xs.map((x) => {
  try {
    const e = window.__loc(x); if (!e || e.ownerDocument !== document) return { medir: true };
    const i = info(e); if (!i) return { v: null };
    const r = e.getBoundingClientRect(), x0 = Math.max(0, r.x), y0 = Math.max(0, r.y);
    if (Math.min(r.right, vp.width) - x0 < 2 || Math.min(r.bottom, vp.height) - y0 < 2) return { v: null };
    return i.motivo ? { v: { sobreImagen: i.sobreImagen, colorTexto: i.color, grande: i.grande, minimo: i.grande ? 3 : 4.5, viewport: vp, inconclusa: true, motivo: i.motivo, p90: null, mediana: null } } : { medir: true };
  } catch (k) { return { medir: true }; }
});
// Mapa xpath → resultado, igual ao de medirContraste, só para os elementos que não chegam a precisar de fotografia.
// Numa página coberta por um aviso são quase todos, e um a um cada um custa várias idas ao browser
async function semFoto(page, xpaths, avanza = () => {}) {
  const out = new Map(), vp = page.viewportSize();
  for (let i = 0; i < xpaths.length; i += 25) {
    avanza(); const l = xpaths.slice(i, i + 25);
    const r = await page.evaluate(`${FONTE_COR}\n(${SEM_FOTO})(${INFO}, ${JSON.stringify(l)}, ${JSON.stringify(vp)})`).catch(() => []);
    r.forEach((x, k) => { if (!x.medir) out.set(l[k], x.v); });
  }
  return out;
}

// Contraste de cada píxel debaixo das letras. «caja» é a zona fotografada e «b» a caixa do elemento, nas mesmas coordenadas
function razoes(png, caja, b, info) {
  const { pre, a } = info.cor, o = info.opacidad, resto = 1 - a * o, R = [], { x, y } = caja;
  // Máscara con las líneas de texto, en píxeles de la captura
  const ex = png.width / caja.width, ey = png.height / caja.height, dentro = new Set();
  for (const q of info.lineas) {
    const x0 = Math.max(0, Math.floor((b.x + q.x - x) * ex)), x1 = Math.min(png.width, Math.ceil((b.x + q.x + q.w - x) * ex)), y0 = Math.max(0, Math.floor((b.y + q.y - y) * ey)), y1 = Math.min(png.height, Math.ceil((b.y + q.y + q.h - y) * ey));
    for (let j = y0; j < y1; j++) for (let k = x0; k < x1; k++) dentro.add(j * png.width + k);
  }
  const hay = dentro.size > 0, ya = new Map();
  const medir = (n) => {
    const i = n * 4, r = png.data[i], g = png.data[i + 1], z = png.data[i + 2], c = (r << 16) | (g << 8) | z; let v = ya.get(c);
    if (v === undefined) { v = razon(lum(pre[0] * o + r * resto, pre[1] * o + g * resto, pre[2] * o + z * resto), lum(r, g, z)); ya.set(c, v); }
    R.push(v);
  };
  if (hay) dentro.forEach(medir); else for (let n = 0; n < png.width * png.height; n++) medir(n);
  R.sort((p, q) => p - q);
  const p = (q) => +R[Math.min(R.length - 1, Math.floor(R.length * q))].toFixed(2);
  // p90: el 90 % de los píxeles del fondo tiene al menos este contraste
  // «zona: texto»: solo así la medición sirve de prueba; «minima» es el peor píxel debajo del texto
  return { p90: p(0.1), mediana: p(0.5), minima: p(0), ...(hay ? { zona: 'texto' } : {}) };
}

// Corre na página: leva o primeiro elemento ao ecrã e esconde o texto dele e dos outros que se veem inteiros no mesmo ecrã.
// Ficam de fora os que se sobrepõem a outro do grupo e os que só ali estão tapados (por um cabeçalho fixo, por exemplo)
const GRUPO = (info, ocultar, xs, vp) => {
  const out = [], nos = new Map(), caixas = [];
  for (const [i, x] of xs.entries()) {
    const e = window.__loc(x); if (!e || e.getRootNode() !== document) continue;
    // O primeiro fica perto do topo, abaixo de um cabeçalho fixo: os seguintes ocupam o resto do ecrã
    if (!i) { e.scrollIntoView({ block: 'center', behavior: 'instant' }); window.scrollBy({ top: e.getBoundingClientRect().top - vp.height * 0.22, behavior: 'instant' }); }
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.x < 0 || r.y < 0 || r.right > vp.width || r.bottom > vp.height) continue;
    const f = info(e, true); if (!f || f.motivo || !f.lineas.length) continue;
    const l = f.lineas.map((q) => [r.x + q.x, r.y + q.y, r.x + q.x + q.w, r.y + q.y + q.h]);
    if (caixas.some((q) => l.some((z) => z[0] < q[2] && z[2] > q[0] && z[1] < q[3] && z[3] > q[1]))) continue;
    caixas.push(...l); out.push({ i, e, info: f, b: { x: r.x, y: r.y } });
  }
  for (const { e } of out) { ocultar(e); for (const [n, v] of window.__estilos) if (!nos.has(n)) nos.set(n, v); }
  window.__estilos = [...nos];
  return out.map(({ e, ...z }) => z);
};
// Pela ordem da página, para os que se veem juntos ficarem no mesmo grupo
const ORDEM = (xs) => { const n = new Map(xs.map((x) => { try { return [x, window.__loc(x)]; } catch (e) { return [x, null]; } })); return xs.sort((a, b) => { const p = n.get(a), q = n.get(b); return !p || !q ? (p ? -1 : q ? 1 : 0) : p === q ? 0 : p.compareDocumentPosition(q) & 4 ? -1 : 1; }); };
// Mapa xpath → resultado: uma fotografia por ecrã em vez de uma por elemento. O que não se puder medir em grupo fica para medirContraste
async function comFoto(page, xpaths, avanza = () => {}) {
  const out = new Map(), vp = page.viewportSize(); let resta = await page.evaluate(ORDEM, [...xpaths]).catch(() => [...xpaths]);
  while (resta.length) {
    avanza(); const l = resta.slice(0, 150), primeiro = resta[0];
    try {
      const g = await page.evaluate(`${FONTE_COR}\n(${GRUPO})(${INFO}, ${OCULTAR}, ${JSON.stringify(l)}, ${JSON.stringify(vp)})`);
      if (g.length) {
        const png = PNG.sync.read(await page.screenshot({ animations: 'disabled' }));
        for (const { i, info, b } of g) out.set(l[i], { sobreImagen: info.sobreImagen, colorTexto: info.color, grande: info.grande, minimo: info.grande ? 3 : 4.5, viewport: vp, ...razoes(png, { x: 0, y: 0, ...vp }, b, info) });
      }
    } catch (e) { /* fica para a medição um a um */ } finally { await page.evaluate(REPONER).catch(() => {}); }
    resta = resta.filter((x) => x !== primeiro && !out.has(x));
  }
  return out;
}

async function medirContraste(page, xpath) {
  const el = await manipular(page, xpath); if (!el) return null;
  try {
    await el.evaluate((e, f) => { if (!window.__cor) (0, eval)(f); }, FONTE_COR);
    const info = await el.evaluate(INFO); if (!info) return null;
    const b = await el.boundingBox(), vp = page.viewportSize(); if (!b) return null;
    const x = Math.max(0, b.x), y = Math.max(0, b.y), caja = { x, y, width: Math.min(b.x + b.width, vp.width) - x, height: Math.min(b.y + b.height, vp.height) - y };
    if (caja.width < 2 || caja.height < 2) return null;
    const base = { sobreImagen: info.sobreImagen, colorTexto: info.color, grande: info.grande, minimo: info.grande ? 3 : 4.5, viewport: vp };
    if (info.motivo) return { ...base, inconclusa: true, motivo: info.motivo, p90: null, mediana: null };
    let png;
    try { await el.evaluate(OCULTAR); png = PNG.sync.read(await page.screenshot({ clip: caja, animations: 'disabled' })); }
    finally { await el.evaluate(REPONER); }
    return { ...base, ...razoes(png, caja, b, info) };
  } finally { await el.dispose().catch(() => {}); }
}

module.exports = { medirContraste, semFoto, comFoto, FONTE_COR };
