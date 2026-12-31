'use strict';
// Localizador único dos elementos. No documento principal é o XPath canónico de sempre (/html[1]/body[1]/a[2]);
// dentro de um shadow root aberto ou de um iframe, cada fronteira junta um segmento: «/html[1]/…/iframe[1] >>> /html[1]/body[1]/img[1]».
const SEP = ' >>> ';

// Disponível em todas as páginas e iframes. __xpl para na fronteira do iframe; __xp atravessa os iframes da mesma origem.
// __loc é o inverso de __xp. Os passos são percorridos à mão: document.evaluate não entra em shadow roots nem encontra elementos SVG.
const FONTE = `(function () {
  const SEP = '${SEP}';
  const local = (e) => { const p = []; for (; e && e.nodeType === 1; e = e.parentElement) { let i = 1; for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) i++; p.unshift(e.tagName.toLowerCase() + '[' + i + ']'); } return '/' + p.join('/'); };
  window.__xpl = function (e) { if (!e || e.nodeType !== 1) return null; const r = e.getRootNode(); return (r.host ? window.__xpl(r.host) + SEP : '') + local(e); };
  window.__xp = function (e) { const x = window.__xpl(e); if (!x) return x; let m = null; try { m = e.ownerDocument.defaultView.frameElement; } catch (z) { /* outra origem */ } return (m ? window.__xp(m) + SEP : '') + x; };
  window.__loc = function (x) { const r = (${andar})(String(x || '').split(SEP), true); return r.resto.length ? null : r.el; };
})();`;

// Segue os segmentos dentro de um documento. Num iframe para e devolve o que falta (ou entra, se puder e «entrar» o pedir).
function andar(segmentos, entrar) {
  let raiz = document;
  for (let i = 0; i < segmentos.length; i++) {
    if (!segmentos[i].startsWith('/')) return { el: null, resto: [] }; // elemento de um aviso já fechado
    let e = null, em = raiz;
    for (const passo of segmentos[i].split('/').slice(1)) {
      const m = /^(.+)\[(\d+)\]$/.exec(passo); if (!m) return { el: null, resto: [] };
      e = [...em.children].filter((c) => c.tagName.toLowerCase() === m[1])[m[2] - 1]; if (!e) return { el: null, resto: [] };
      em = e;
    }
    if (!e) return { el: null, resto: [] };
    if (i === segmentos.length - 1) return { el: e, resto: [] };
    if (e.shadowRoot) { raiz = e.shadowRoot; continue; }
    let d = null; if (entrar) try { d = e.contentDocument; } catch (z) { /* outra origem */ }
    if (!d) return { el: e, resto: segmentos.slice(i + 1) };
    raiz = d;
  }
  return { el: null, resto: [] };
}

// ElementHandle do elemento, também em iframes de outra origem; null se não existir
async function manipular(page, xpath) {
  let marco = page.mainFrame ? page.mainFrame() : page, segmentos = String(xpath || '').split(SEP);
  for (;;) {
    const h = await marco.evaluateHandle(`(${andar})(${JSON.stringify(segmentos)}, false)`);
    const el = (await h.getProperty('el')).asElement(), resto = await (await h.getProperty('resto')).jsonValue();
    await h.dispose();
    if (!el || !resto.length) return el;
    marco = await el.contentFrame(); if (!marco) return null;
    segmentos = resto;
  }
}

// Alvos do axe (um seletor por documento; uma lista de seletores quando há shadow DOM) → localizadores
async function deAlvos(marco, alvos, prefixo = '') {
  if (!alvos.length) return [];
  const xs = await marco.evaluate((ls) => ls.map((sels) => { try { let raiz = document, e = null; for (const s of sels) { e = raiz.querySelector(s); if (!e) return null; raiz = e.shadowRoot; } return window.__xpl(e); } catch (z) { return null; } }), alvos.map((a) => [].concat(a[0])));
  const out = xs.map((x, i) => (x && alvos[i].length === 1 ? prefixo + x : null));
  const dentro = new Map();
  xs.forEach((x, i) => { if (x && alvos[i].length > 1) { if (!dentro.has(x)) dentro.set(x, []); dentro.get(x).push(i); } });
  for (const [x, is] of dentro) {
    try {
      const el = await manipular(marco, x), f = el && (await el.contentFrame()); if (!f) continue;
      const r = await deAlvos(f, is.map((i) => alvos[i].slice(1)), prefixo + x + SEP);
      is.forEach((i, k) => { out[i] = r[k]; });
    } catch (e) { /* o iframe desapareceu: fica sem localizador */ }
  }
  return out;
}

// Seletores do QualWeb: os de um iframe não dizem em que documento estão («html > body > img») e os de um shadow root vêm colados
// ao do hospedeiro («…div:nth-child(4)img:nth-of-type(1)»). Procura em todos os documentos e compara com o HTML do resultado; na dúvida, null.
function noNavegador(pares) {
  const docs = []; const juntar = (d) => { docs.push(d); for (const f of d.querySelectorAll('iframe,frame')) { let c = null; try { c = f.contentDocument; } catch (z) { /* outra origem */ } if (c && c.documentElement) juntar(c); } }; juntar(document);
  const limpar = (h) => h.replace(/ (?:qw-[a-z-]+|_documentSelector)="[^"]*"/g, '');
  const texto = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const prof = (e) => { let n = 0; for (; e; e = e.parentElement) n++; return n; };
  const um = (raiz, s) => [...raiz.querySelectorAll(s)].filter((e) => prof(e) === s.split(' > ').length)[0] || null;
  const em = (d, sel) => { try { const ps = sel.split(/(?<=\))(?=[a-z])/i); let e = um(d, ps[0]); for (const s of ps.slice(1)) e = e && e.shadowRoot && um(e.shadowRoot, s); return e || null; } catch (z) { return null; } };
  const abre = (e) => limpar(e.cloneNode(false).outerHTML).replace(/<\/[^<>]*>$/, '');
  const comum = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
  return pares.map(({ selector, html }) => {
    if (!selector) return null;
    const c = docs.map((d) => em(d, selector)).filter(Boolean);
    if (!c.length) return null;
    const doPrincipal = c.length === 1 && c[0].ownerDocument === document;
    if (!html) return doPrincipal ? window.__xp(c[0]) : null;
    const h = limpar(html), iguais = c.filter((e) => h.startsWith(abre(e)));
    if (iguais.length === 1) return window.__xp(iguais[0]);
    // Sem correspondência: a página pode ter mudado um atributo entre as duas cargas, mas só se não houver outro candidato
    if (!iguais.length) return doPrincipal ? window.__xp(c[0]) : null;
    const t = texto(h).slice(0, 400), n = iguais.map((e) => (t ? comum(t, e.textContent.replace(/\s+/g, ' ').trim()) : 0)), max = Math.max(...n);
    return max > 0 && n.filter((x) => x === max).length === 1 ? window.__xp(iguais[n.indexOf(max)]) : null;
  });
}
async function deQualweb(page, resultados) {
  const pares = new Map(); const chave = (q) => `${q.elemento.selector}\n${String(q.elemento.html || '').slice(0, 4000)}`;
  for (const q of resultados) if (q.elemento.selector) pares.set(chave(q), { selector: q.elemento.selector, html: String(q.elemento.html || '').slice(0, 4000) });
  const ks = [...pares.keys()], xs = await page.evaluate(noNavegador, [...pares.values()]);
  const por = new Map(ks.map((k, i) => [k, xs[i]])), xpaths = {};
  for (const q of resultados) {
    const s = q.elemento.selector; q.elemento.xpath = s ? por.get(chave(q)) : null; if (!s) continue;
    // O mesmo seletor em documentos diferentes não identifica nenhum
    xpaths[s] = s in xpaths && xpaths[s] !== q.elemento.xpath ? null : q.elemento.xpath;
  }
  return xpaths;
}

module.exports = { SEP, FONTE, manipular, deAlvos, deQualweb };
