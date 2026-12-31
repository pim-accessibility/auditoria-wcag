'use strict';
// axe-core em todos os documentos: o axe do documento principal pede os resultados aos iframes, por isso tem de estar em cada um.
const fs = require('fs');
const { deAlvos } = require('../localizador');

const FUENTE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ETIQUETAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Também iframes de outra origem; em cada iframe fica registado se o axe do topo chegou a pedir a análise
const PREPARAR = `${FUENTE}\n;axe.configure({ allowedOrigins: ['<unsafe_all_origins>'] }); window.__axePedido = false; window.addEventListener('message', (e) => { if (/axe\\.start/.test(typeof e.data === 'string' ? e.data : '')) window.__axePedido = true; }, true); true`;

const limite = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('sem resposta')), ms); })]).finally(() => clearTimeout(t)); };
const endereco = (f) => { const u = f.url(); try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin + x.pathname : u.slice(0, 120); } catch (e) { return u.slice(0, 120) || '(sem endereço)'; } };

// «dentro»: localizador de um elemento, para analisar só essa parte
async function correrAxe(page, dentro = null) {
  const avisos = [], principal = page.mainFrame();
  await principal.evaluate(PREPARAR);
  let marcos = page.frames().filter((f) => f !== principal); const com = [];
  // Só uma parte da página: contam apenas os iframes que estão lá dentro
  if (dentro) { const l = await Promise.all(marcos.map(async (f) => { try { let t = f; while (t.parentFrame() !== principal) t = t.parentFrame(); return await limite((await t.frameElement()).evaluate((e, x) => { const z = window.__loc(x); for (let n = e; n; n = n.parentElement || n.getRootNode().host) if (n === z) return true; return false; }, dentro), 5000); } catch (e) { return false; } })); marcos = marcos.filter((f, i) => l[i]); }
  // Um iframe sem área visível não tem conteúdo para analisar
  const visivel = async (f) => { try { const e = await f.frameElement(); return await e.evaluate((x) => { const r = x.getBoundingClientRect(); return r.width > 1 && r.height > 1 && x.checkVisibility({ visibilityProperty: true }); }); } catch (e) { return false; } };
  const falhou = async (f, porque, src) => { if (await visivel(f)) avisos.push(`axe: iframe não analisado (${porque}): ${endereco(src ? { url: () => src } : f)}`); };
  // Um iframe com src que ficou em about:blank (lazy, bloqueado) ou numa página de erro do browser não tem o conteúdo que devia
  const porCarregar = async (f) => { const u = f.url(); if (/^chrome-error:/.test(u)) return true; if (u && u !== 'about:blank') return false; try { return await (await f.frameElement()).evaluate((e) => !e.hasAttribute('srcdoc') && /^(?!about:|javascript:)./i.test((e.getAttribute('src') || '').trim())); } catch (e) { return false; } };
  await Promise.all(marcos.map(async (f) => { try {
    if (await limite(porCarregar(f), 5000)) { const src = await (await f.frameElement()).evaluate((e) => e.src || ''); return await falhou(f, 'não carregou', src); }
    await limite(f.evaluate(PREPARAR), 10000); com.push(f); } catch (e) { await falhou(f, String(e.message).split('\n')[0].slice(0, 60)); } }));
  const correr = (iframes) => page.evaluate(async ({ tags, iframes, dentro }) => {
    const res = await window.axe.run((dentro && window.__loc(dentro)) || document, { runOnly: { type: 'tag', values: tags }, iframes, pingWaitTime: 2000 });
    const nodo = (n) => ({ target: n.target, html: n.html, mensaje: n.failureSummary || '', datos: (n.any[0] && n.any[0].data) || null });
    const g = (l) => l.map((x) => ({ id: x.id, impacto: x.impact, nodos: x.nodes.map(nodo) }));
    return { violaciones: g(res.violations), incompletos: g(res.incomplete), correctos: g(res.passes), noAplicables: res.inapplicable.map((x) => x.id) };
  }, { tags: ETIQUETAS, iframes, dentro });
  let ax;
  try { ax = await correr(true); }
  catch (e) {
    if (!marcos.length) throw e;
    avisos.push(`axe: a análise com iframes falhou (${String(e.message).split('\n')[0].slice(0, 80)}); repetida só no documento principal`);
    await principal.evaluate('axe.reset && axe.reset(); axe._running = false;').catch(() => {}); ax = await correr(false); com.length = 0;
    for (const f of marcos) await falhou(f, 'excluído na repetição');
  }
  for (const f of com) if (!(await limite(f.evaluate(() => window.__axePedido), 5000).catch(() => false))) await falhou(f, 'o axe não obteve resposta');
  const nodos = [...ax.violaciones, ...ax.incompletos, ...ax.correctos].flatMap((x) => x.nodos);
  const xs = await deAlvos(principal, nodos.map((n) => n.target));
  nodos.forEach((n, i) => { n.xpath = xs[i]; n.selector = n.target.map((t) => [].concat(t).join(' >>> ')).join(' >>> '); delete n.target; });
  return { ...ax, avisos };
}

module.exports = { correrAxe };
