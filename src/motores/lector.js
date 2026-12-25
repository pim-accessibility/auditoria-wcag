'use strict';
// Leitor de ecrã virtual (@guidepup/virtual-screen-reader): percorre a página como um leitor de ecrã, elemento a elemento,
// e guarda o que seria anunciado. É um simulador: dá indícios, não substitui o NVDA nem o VoiceOver.
// Os indícios aparecem numa secção própria do relatório e nunca mudam o estado dos critérios.
const fs = require('fs');
const path = require('path');

const DIR = path.join(path.dirname(require.resolve('@guidepup/virtual-screen-reader')), '..');
const FUENTE = [path.join(DIR, 'esm', 'index.browser.js'), path.join(DIR, 'lib', 'esm', 'index.browser.js')].find((f) => fs.existsSync(f));
const URL_MODULO = 'https://leitor-virtual.invalid/leitor.js';
const MAX_FRASES = 1500;
const MAX_MS = 90000;

// Papéis que têm de ter nome acessível. O leitor anuncia só o papel quando o nome falta.
const PAPEIS = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'menuitem', 'tab', 'image', 'img', 'dialog', 'heading']);
const GENERICOS = /^(aqui|clique aqui|carregue aqui|ver|ver mais|saber mais|saiba mais|ler mais|mais|aquí|haga clic aquí|haz clic aquí|pulse aquí|pincha aquí|ver más|leer más|saber más|más|más información|here|click here|more|read more|learn more)$/i;
const ZONAS = new Set(['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'search', 'region', 'form']);
// Estados que o leitor junta ao papel (não são nomes)
const ESTADO = /^(not |partially )?(checked|expanded|collapsed|pressed|selected|disabled|required|invalid|multi-selectable|read only|editable|busy|current.*|level \d+|has popup.*|orientated .*|max value.*|min value.*|current value.*|autocomplete.*|placeholder.*|\d+ .*|.*opens.*)$/i;

function indicio(frase) {
  const partes = frase.split(', ').map((s) => s.trim());
  const papel = partes[0];
  if (!PAPEIS.has(papel)) return null;
  const nome = partes[1];
  if (!nome || ESTADO.test(nome)) return 'sem-nome';
  if (papel === 'link' && GENERICOS.test(nome.replace(/[.…»>\s]+$/, ''))) return 'nome-generico';
  return null;
}

async function preparar(ctx) {
  await ctx.route(URL_MODULO, (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(FUENTE, 'utf8') }));
}

async function ler(page) {
  const r = await page.evaluate(async ({ url, maxFrases, maxMs }) => {
    const { virtual } = await import(url);
    const itens = []; const t0 = Date.now(); let cortado = false;
    await virtual.start({ container: document.body });
    try {
      for (;;) {
        const frase = await virtual.lastSpokenPhrase();
        let n = virtual.activeNode; if (n && n.nodeType !== 1) n = n.parentElement;
        itens.push({ frase, xpath: n ? window.__xp(n) : null, html: n && n !== document.body ? n.outerHTML.slice(0, 300) : '' });
        if (frase === 'end of document') break;
        if (itens.length >= maxFrases || Date.now() - t0 > maxMs) { cortado = true; break; }
        await virtual.next();
      }
    } finally { await virtual.stop(); }
    return { itens, cortado };
  }, { url: URL_MODULO, maxFrases: MAX_FRASES, maxMs: MAX_MS });

  const frases = r.itens.filter((i) => i.frase).map((i) => ({ ...i, indicio: indicio(i.frase) }));
  return {
    cortado: r.cortado,
    frases: frases.map((f) => (f.indicio ? f : { frase: f.frase, indicio: null })),
    indicios: frases.filter((f) => f.indicio),
    titulos: frases.filter((f) => /^heading\b/.test(f.frase)).map((f) => f.frase),
    zonas: frases.filter((f) => ZONAS.has(f.frase.split(', ')[0])).map((f) => f.frase)
  };
}

module.exports = { preparar, ler, indicio };
