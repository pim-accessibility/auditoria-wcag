'use strict';
// Lê cada página com o VoiceOver real em macOS, através do Guidepup, e guarda o que ele disse: leitura contínua, títulos e percurso com Tab.
// Uso: node ler.js pedido.json saida.json [webkit|chromium]. Também é chamado por bin/auditar.js --voiceover neste computador.
// Termina sempre com um ficheiro de saída: se o VoiceOver falhar, o relatório diz porquê em vez de ficar sem a secção.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { recolher } = require('../nvda/ler');
const carregar = require('../../src/carregar');
const cookies = require('../../src/cookies');
const LIMITES = { frases: 400, ms: 6 * 60000, titulos: 60, tab: 80 };
const limpar = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const curto = (e) => limpar(e && e.message ? e.message : e).slice(0, 200);
// Instruções de uso que o VoiceOver acrescenta ao fim de uns segundos: não são o anúncio do elemento
const AJUDA = /^(you are currently on|to (click|enter|exit|interact|select|begin)|está (atualmente|actualmente|neste momento) (num|numa|em|en)|para (clicar|sair|introduzir|interagir|salir|hacer))\b/i;
// O Guidepup insiste sem fim até encontrar a janela: sem prazo, uma página prendia a leitura toda
const comPrazo = (p, ms, o) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(o)), ms); })]).finally(() => clearTimeout(t)); };
const semAjuda = (f) => limpar(f).split(/(?<=\.)\s+/).filter((p) => !AJUDA.test(p)).join(' ').replace(/\.\s*$/, '');

const CHAVE = () => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; if (!e || e === document.body) return null; const p = []; for (let a = e; a; a = a.parentElement || (a.getRootNode().host || null)) p.push([...(a.parentElement ? a.parentElement.children : [a])].indexOf(a)); return p.join('.'); };
const LARGAR = () => { window.scrollTo(0, 0); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };

async function lerPagina({ page, voiceOver, navegar, tecla, pagina, limites = LIMITES }) {
  const { url } = pagina;
  const resp = await carregar.abrir(page, url); await page.waitForTimeout(2000);
  await carregar.conferir(page, resp, pagina); await cookies.tratar(page, pagina);
  const vo = { clearSpokenPhraseLog: () => voiceOver.clearSpokenPhraseLog(), spokenPhraseLog: async () => (await voiceOver.spokenPhraseLog()).map(semAjuda).filter(Boolean) };
  const topo = async () => { await page.evaluate(LARGAR); await navegar(page); };
  await topo();
  const fim = Date.now() + limites.ms, primeira = semAjuda(await voiceOver.lastSpokenPhrase());
  const leitura = await recolher(vo, () => voiceOver.next(), limites.frases, fim);
  if (primeira && primeira !== leitura.frases[0]) leitura.frases.unshift(primeira);
  // Prova de que leu mesmo a página, e não outra janela
  const palavras = await page.evaluate(() => [...new Set((document.body.innerText.toLowerCase().match(/[\p{L}]{5,}/gu) || []))].slice(0, 400)), dito = leitura.frases.join(' ').toLowerCase();
  if (!leitura.frases.length || (palavras.length && !palavras.some((p) => dito.includes(p)))) return { url, erro: 'O VoiceOver não chegou ao conteúdo da página.' };
  await topo();
  const titulos = await recolher(vo, () => voiceOver.nextHeading(), limites.titulos, fim + 60000, (f) => /heading not found|cabeçalho não encontrado|título não encontrado|encabezado no encontrado/i.test(f));
  await topo(); await page.evaluate(LARGAR);
  const vistos = new Set(), tab = [];
  for (let i = 0; i < limites.tab && Date.now() < fim + 180000; i++) {
    await voiceOver.clearSpokenPhraseLog(); await voiceOver.press(tecla);
    const chave = await page.evaluate(CHAVE).catch(() => null);
    if (!chave || vistos.has(chave)) break; // saiu da página ou deu a volta
    vistos.add(chave); tab.push((await vo.spokenPhraseLog()).join(', ') || '(silêncio)');
  }
  return { url, cortado: leitura.cortado, leitura: leitura.frases, titulos: titulos.frases, tab };
}

// «paginas»: [{ url, nome, login… }]. «lancar» abre o browser, à vista: o VoiceOver só lê janelas visíveis
async function lerTodas(paginas, { guidepup, navegarPara, aplicacao, lancar, tecla, avisar = () => {}, limites }) {
  const { voiceOver } = guidepup, saida = { version: null, paginas: [] };
  const b = await lancar();
  try {
    const abrir = async (p) => { const ctx = await b.newContext({ viewport: null, ...carregar.opcoesSessao(p) }); await carregar.injetarSessao(ctx, p); return ctx; };
    await voiceOver.start({ capture: 'initial' });
    try {
      try { saida.version = String(voiceOver.version || '') || null; } catch (e) { /* sem versão */ }
      const ms = Math.min(LIMITES.ms, Math.floor(45 * 60000 / paginas.length));
      for (const [i, p] of paginas.entries()) {
        avisar(i, p); let ctx = null, r;
        try { ctx = await abrir(p); const page = await ctx.newPage(); r = await lerPagina({ page, voiceOver, tecla, pagina: { ...p }, limites: { ...LIMITES, ms, ...limites }, navegar: (pg) => comPrazo(navegarPara({ voiceOver, page: pg, applicationId: aplicacao, capture: 'initial' }), 90000, 'O VoiceOver não chegou à janela do navegador.') }); } catch (e) { r = { erro: curto(e) }; }
        if (ctx) await ctx.close().catch(() => {});
        r = { ...r, url: p.nome || p.url }; saida.paginas.push(r); console.log(r.erro ? `  VoiceOver: não lida: ${r.erro}` : `  VoiceOver: ${r.leitura.length} anúncios, ${r.titulos.length} títulos, ${r.tab.length} paragens de Tab`);
      }
    } finally { await voiceOver.stop().catch(() => {}); }
  } finally { await b.close().catch(() => {}); }
  return saida;
}
// No Safari, Tab só para nos campos; as ligações percorrem-se com Opção+Tab
const teclaDe = (browser) => (browser === 'webkit' ? 'Alt+Tab' : 'Tab');
const deGuidepup = () => ({ guidepup: require('@guidepup/guidepup'), navegarPara: require('@guidepup/playwright/lib/navigateVoiceOverToWebContent').navigateVoiceOverToWebContent, ids: require('@guidepup/playwright/lib/applicationIdMap').applicationIdMap });

async function principal(pedido, browser) {
  const { guidepup, navegarPara, ids } = deGuidepup(), pw = require('playwright');
  let srv = null, alvos = (pedido.urls || []).map((url) => ({ url, nome: url }));
  if (pedido.html) { const f = require('../github/pedido').gravarHtml(pedido.html, fs.mkdtempSync(path.join(os.tmpdir(), 'vo-'))); srv = await require('../../src/servidor').iniciar(path.dirname(f)); alvos = [{ url: srv.url + encodeURIComponent(path.basename(f)), nome: pedido.html.nome }]; }
  try { return await lerTodas(alvos, { guidepup, navegarPara, aplicacao: ids[browser], tecla: teclaDe(browser), lancar: () => pw[browser].launch({ headless: false }), avisar: (i, p) => console.log(`VoiceOver: ${p.nome}`) }); } finally { if (srv) await srv.cerrar(); }
}

if (require.main === module) {
  const [ent, sai, browser = 'webkit'] = process.argv.slice(2), gravar = (d) => fs.writeFileSync(sai, JSON.stringify(d, null, 1));
  setTimeout(() => process.exit(0), 55 * 60000).unref();
  gravar({ erro: 'O VoiceOver não terminou a tempo.', paginas: [] });
  (async () => principal(JSON.parse(fs.readFileSync(ent, 'utf8')), browser))()
    .then(gravar, (e) => { console.error(e); gravar({ erro: curto(e), paginas: [] }); }).then(() => process.exit(0));
}
module.exports = { lerPagina, lerTodas, semAjuda, teclaDe, deGuidepup };
