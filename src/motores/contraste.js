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
const INFO = (e) => {
  e.scrollIntoView({ block: 'center', behavior: 'instant' });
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
  const css = s.webkitTextFillColor || s.color, cor = window.__cor(css);
  if (e.namespaceURI !== 'http://www.w3.org/1999/xhtml') motivo = motivo || 'texto SVG';
  if (!cor) motivo = motivo || 'color no interpretable'; else if (cor.a * opacidad < 0.02) motivo = motivo || 'texto transparente';
  return { motivo, cor, opacidad: opacidad, color: css, grande: fs >= 24 || (fs >= 18.66 && fw >= 700), sobreImagen: sobre };
};
// Texto oculto para fotografiar solo el fondo real; se guarda el atributo style exacto de cada nodo
const OCULTAR = (e) => { const l = window.__estilos = []; for (const n of [e, ...e.querySelectorAll('*')]) { if (!n.style) continue; l.push([n, n.getAttribute('style')]); for (const [k, v] of [['transition', 'none'], ['color', 'transparent'], ['-webkit-text-fill-color', 'transparent'], ['text-shadow', 'none']]) n.style.setProperty(k, v, 'important'); } };
// Primero sin transición, para que la vuelta al color original sea inmediata. Sin el setAttribute previo, Chrome deja un style="" vacío
const REPONER = () => { const l = window.__estilos || []; delete window.__estilos; const poner = ([n, v]) => { if (v === null) { n.setAttribute('style', ''); n.removeAttribute('style'); } else n.setAttribute('style', v); }; for (const x of l) { poner(x); x[0].style.setProperty('transition', 'none', 'important'); } if (l.length) void getComputedStyle(l[0][0]).color; l.forEach(([n]) => void getComputedStyle(n).color); l.forEach(poner); };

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
    const { pre, a } = info.cor, o = info.opacidad, resto = 1 - a * o, R = [];
    for (let i = 0; i < png.data.length; i += 4) {
      const [r, g, z] = [png.data[i], png.data[i + 1], png.data[i + 2]];
      R.push(razon(lum(pre[0] * o + r * resto, pre[1] * o + g * resto, pre[2] * o + z * resto), lum(r, g, z)));
    }
    R.sort((p, q) => p - q);
    const p = (q) => +R[Math.min(R.length - 1, Math.floor(R.length * q))].toFixed(2);
    // p90: el 90 % de los píxeles del fondo tiene al menos este contraste
    return { ...base, p90: p(0.1), mediana: p(0.5) };
  } finally { await el.dispose().catch(() => {}); }
}

module.exports = { medirContraste, FONTE_COR };
