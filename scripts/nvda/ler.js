'use strict';
// Lê cada página com o NVDA real em Windows, através do Guidepup, e guarda o que o NVDA disse:
// leitura contínua (seta para baixo), títulos (H) e percurso com Tab. Uso: node ler.js pedido.json saida.json
// Termina sempre com um ficheiro de saída: se o NVDA falhar, o relatório diz porquê em vez de ficar sem a secção.
const fs = require('fs');
const os = require('os');
const path = require('path');
const carregar = require('../../src/carregar');
const { HA, FIM, porFim, tirarFim } = require('../voiceover/ler'); // a mesma marca de fim e a mesma contagem do que a página tem
const LIMITES = { frases: 400, ms: 6 * 60000, titulos: 60, tab: 80 };
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const limpar = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const curto = (e) => limpar(e && e.message ? e.message : e).slice(0, 200);

// Repete um comando e recolhe as frases até «fim». Se ficar parado na mesma frase antes disso, ou chegar ao limite, conta como cortado e guarda-se
// uma só das repetições finais, porque já não se sabe quantas são da página
const PARADO = 12;
async function recolher(nvda, comando, max, fimMs, fim = () => false) {
  const out = []; let iguais = 0;
  for (let i = 0; i < max; i++) {
    if (Date.now() > fimMs) return { frases: out, cortado: true };
    await nvda.clearSpokenPhraseLog();
    await comando();
    const f = limpar((await nvda.spokenPhraseLog()).join(', '));
    if (fim(f)) return { frases: out, cortado: false };
    iguais = f && f === out[out.length - 1] ? iguais + 1 : 0;
    if (iguais >= PARADO) return { frases: out.slice(0, out.length - iguais + 1), cortado: true };
    if (f) out.push(f);
  }
  return { frases: out, cortado: true };
}

// O NVDA só lê a página se a janela do navegador estiver à frente e em modo de navegação
async function irParaConteudo({ nvda, page, C, teclas, mod }) {
  const alvo = limpar(await page.title()).toLowerCase().slice(0, 40);
  const naFrente = async () => { await nvda.perform(C.reportTitle); const t = limpar(await nvda.lastSpokenPhrase()).toLowerCase(); return (alvo && t.includes(alvo)) || t.includes('chrome for testing') || t.includes('chromium'); };
  await page.bringToFront();
  for (let i = 0; !(await naFrente()); i++) {
    if (i >= 10) throw new Error('Não foi possível pôr a janela do navegador à frente.');
    await nvda.perform({ keyCode: [teclas.Escape], modifiers: [mod.Alt] }, { capture: false }); await pausa(500);
  }
  await page.evaluate(() => { window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); });
  await nvda.perform(C.exitFocusMode, { capture: false }); await pausa(200);
  await topo({ nvda, teclas, mod });
}
const topo = async ({ nvda, teclas, mod }) => { await nvda.perform({ keyCode: [teclas.Home], modifiers: [mod.Control] }, { capture: false }); await pausa(300); };

async function lerPagina({ page, nvda, C, teclas, mod, url }) {
  const resp = await carregar.abrir(page, url); await page.waitForTimeout(2000);
  await carregar.conferir(page, resp);
  // Com o aviso de cookies aberto, o NVDA só lia o aviso
  const pg = { url }; if (await require('../../src/cookies').tratar(page, pg)) { const r = await carregar.abrir(page, url); await page.waitForTimeout(2000); await carregar.conferir(page, r); }
  const amb = { nvda, page, C, teclas, mod };
  await porFim(page);
  await irParaConteudo(amb);
  const fim = Date.now() + LIMITES.ms;
  const leitura = await recolher(nvda, () => nvda.next(), LIMITES.frases, fim, (f) => f.includes(FIM));
  await tirarFim(page);
  // Prova de que o NVDA leu mesmo a página, e não outra janela
  const palavras = await page.evaluate(() => [...new Set((document.body.innerText.toLowerCase().match(/[\p{L}]{5,}/gu) || []))].slice(0, 400));
  const dito = leitura.frases.join(' ').toLowerCase();
  if (!leitura.frases.length || (palavras.length && !palavras.some((p) => dito.includes(p)))) return { url, erro: 'O NVDA não chegou ao conteúdo da página.' };
  await topo(amb);
  const ha = await page.evaluate(HA).catch(() => null) || {};
  const titulos = await recolher(nvda, () => nvda.nextHeading(), LIMITES.titulos, fim + 60000, (f) => /no next heading/i.test(f));
  await page.evaluate(() => { window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); });
  await topo(amb);
  // Regista cada foco, mesmo que a página o retire logo a seguir (onfocus="blur()")
  await page.evaluate(() => { window.__focos = 0; document.addEventListener('focus', () => { window.__focos++; }, true); });
  const vistos = new Set(); const tab = []; let focos = 0, tudo = false;
  for (let i = 0; i < LIMITES.tab && Date.now() < fim + 180000; i++) {
    await nvda.clearSpokenPhraseLog(); await nvda.press('Tab'); await pausa(80);
    const chave = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return `perdido:${window.__focos}`; const p = []; for (let a = e; a; a = a.parentElement) p.push([...(a.parentElement ? a.parentElement.children : [a])].indexOf(a)); return p.join('.'); }).catch(() => null);
    const n = await page.evaluate(() => window.__focos).catch(() => focos);
    if (!chave) break; // a página deixou de responder
    if (vistos.has(chave) || n === focos) { tudo = true; break; } // saiu da página ou deu a volta
    focos = n; vistos.add(chave); const f = limpar((await nvda.spokenPhraseLog()).join(', ')); tab.push(f || '(silêncio)');
  }
  const faltam = titulos.frases.length < (ha.titulos || 0) || (ha.tab && !tab.length);
  return { url, cortado: leitura.cortado || titulos.cortado || !tudo || !!faltam || !!pg.avisoAberto || carregar.semFim(page), leitura: leitura.frases, titulos: titulos.frases, tab };
}

async function principal(pedido, { guidepup, chromium }) {
  const { nvda, NVDAKeyCodeCommands: C, WindowsKeyCodes: teclas, WindowsModifiers: mod } = guidepup;
  const saida = { version: null, paginas: [] };
  // Um ficheiro HTML é servido só para este computador; no relatório aparece pelo nome
  let srv = null, alvos = pedido.urls.map((url) => ({ url, nome: url }));
  if (pedido.html) { const f = require('../github/pedido').gravarHtml(pedido.html, fs.mkdtempSync(path.join(os.tmpdir(), 'nvda-'))); srv = await require('../../src/servidor').iniciar(path.dirname(f)); alvos = [{ url: srv.url + encodeURIComponent(path.basename(f)), nome: pedido.html.nome }]; }
  const b = await chromium.launch({ headless: false, args: ['--start-maximized', '--force-renderer-accessibility'] });
  try {
    const page = await (await b.newContext({ viewport: null })).newPage();
    await page.goto('about:blank'); await nvda.start({ capture: 'initial' });
    try {
      try { saida.version = String(nvda.version || '') || null; } catch (e) { /* sem versão */ }
      for (const { url, nome } of alvos) {
        console.log(`NVDA: ${nome}`);
        try { saida.paginas.push({ ...await lerPagina({ page, nvda, C, teclas, mod, url }), url: nome }); } catch (e) { saida.paginas.push({ url: nome, erro: curto(e) }); }
        const p = saida.paginas[saida.paginas.length - 1]; console.log(p.erro ? `  não lida: ${p.erro}` : `  ${p.leitura.length} anúncios, ${p.titulos.length} títulos, ${p.tab.length} paragens de Tab`);
      }
    } finally { await nvda.stop().catch(() => {}); }
  } finally { await b.close(); if (srv) await srv.cerrar(); }
  return saida;
}

if (require.main === module) {
  const [ent, sai] = process.argv.slice(2);
  const gravar = (d) => fs.writeFileSync(sai, JSON.stringify(d, null, 1));
  const limite = setTimeout(() => { process.exit(0); }, 50 * 60000); limite.unref();
  gravar({ erro: 'O NVDA não terminou a tempo.', paginas: [] });
  (async () => principal(JSON.parse(fs.readFileSync(ent, 'utf8')), { guidepup: require('@guidepup/guidepup'), chromium: require('playwright').chromium }))()
    .then(gravar, (e) => { console.error(e); gravar({ erro: curto(e), paginas: [] }); }).then(() => process.exit(0));
}
module.exports = { recolher, lerPagina, principal };
